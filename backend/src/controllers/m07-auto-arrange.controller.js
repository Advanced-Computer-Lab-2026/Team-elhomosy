import mongoose from 'mongoose';
import { SchedulingPreference } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { SLOT_TYPES } from '../constants/enums.js';
import { findValidWeeks, rankWeeks } from '../services/m07-auto-arrange.js';
import { SCHEDULE_STATUS } from '../services/m09-schedule-rules.js'; // draft / ready_for_review / processed
import { assignSlot, releaseSlot, moveSlot } from '../services/seats.js';
import { linkedRequests } from '../services/extraHoursEntries.js';
import { loadSchedule, loadOfferings, clashesOf, shapeSchedule } from './m07-draft-groups.controller.js';

/**
 * MODULE 7, Sprint 2: AUTO-ARRANGE an advising student's DRAFT schedule.
 * Picks clash-free lecture / tutorial / lab groups for every course already in the draft (Module 6 decides the
 * courses), ranked by the student's scheduling preferences. The search and ranking are pure functions in
 * services/m07-auto-arrange.js; this file loads the data and checks who may use it.
 *
 *   GET  /api/offerings/drafts/:scheduleId/auto-arrange         the best 3 options (read-only)
 *   POST /api/offerings/drafts/:scheduleId/auto-arrange/apply   apply one option: every seat in ONE transaction
 *
 * Who: an Advisor (only their own advising students) or the Coordinator (everyone), like the manual
 * "Assign groups" flow in m07-draft-groups.controller.js (loadSchedule does the check).
 */

const FIELD = { lecture: 'lectureGroup', tutorial: 'tutorialGroup', lab: 'labGroup' };
const sameId = (a, b) => a != null && b != null && String(a) === String(b);

const assertDraft = (schedule) => {
  if (schedule.status !== SCHEDULE_STATUS.DRAFT) {
    throw new ApiError(409, 'Auto-arrange works only on a draft schedule. Once it is ready for the student, changes go through slot-change requests');
  }
};

/** The draft's courses in the shape the search expects: { courseId, code, offering }. */
const draftCourses = (schedule, offerings) =>
  schedule.entries.map((e) => {
    const offering = offerings.get(String(e.offering));
    return { courseId: e.course, code: offering?.course?.code ?? 'A course in the draft', name: offering?.course?.name, offering };
  });

/** Every group the student holds now (each counts as available even when full: it is their own seat). */
const heldGroups = (schedule) => schedule.entries.flatMap((e) => SLOT_TYPES.map((t) => e[FIELD[t]])).filter(Boolean);

const shapeGroup = (g) => (g ? { _id: g._id, groupNumber: g.groupNumber, sessions: g.sessions } : null);

function shapeOption(option, courses) {
  return {
    courses: option.courses.map((row, i) => ({
      courseId: row.courseId,
      code: row.code,
      name: courses[i].name,
      lecture: shapeGroup(row.lecture),
      tutorial: shapeGroup(row.tutorial),
      lab: shapeGroup(row.lab),
    })),
    score: option.score,
    gaps: option.gaps,
    metCount: option.metCount,
    totalCount: option.totalCount,
    satisfied: option.satisfied,
    missed: option.missed,
  };
}

// ---------------------------------------------------------------- GET /api/offerings/drafts/:scheduleId/auto-arrange

/**
 * Up to 3 clash-free weeks for the draft, best first.
 * Returns { options, rankedBy, partial, reason }
 *   options   [{ courses: [{ courseId, code, name, lecture, tutorial, lab }], score, gaps, metCount, totalCount, satisfied, missed }]
 *   rankedBy  'preferences', or 'gaps' when the student has no preferences for the term
 *   partial   true when the search hit its time limit (the options are the best found so far)
 *   reason    why there is no option (names the blocking course), else null
 * READ-ONLY: nothing (seats, schedule) is changed here.
 */
export const getAutoArrangeOptions = asyncHandler(async (req, res) => {
  const schedule = await loadSchedule(req.params.scheduleId, req.user);
  assertDraft(schedule);
  const offerings = await loadOfferings(schedule);
  const courses = draftCourses(schedule, offerings);
  const preference = await SchedulingPreference.findOne({ student: schedule.student._id, term: schedule.term }).lean();

  const found = findValidWeeks(courses, heldGroups(schedule));
  const { options, rankedBy } = rankWeeks(found.weeks, preference);
  res.json({ options: options.map((o) => shapeOption(o, courses)), rankedBy, partial: found.partial, reason: found.reason });
});

// ---------------------------------------------------------------- POST /api/offerings/drafts/:scheduleId/auto-arrange/apply

const NO_LONGER = 'so this option is no longer available. Refresh the options and choose again';

/** Body check before the transaction: { courses: [{ courseId, lectureGroup, tutorialGroup, labGroup }] }. */
function readApplyBody(body) {
  const courses = body?.courses;
  if (!Array.isArray(courses) || courses.length === 0) throw new ApiError(400, 'Send courses: one row per course of the draft');
  for (const row of courses) {
    if (!row || !mongoose.isValidObjectId(row.courseId)) throw new ApiError(400, 'Every row needs a valid courseId');
    for (const t of SLOT_TYPES) {
      const v = row[FIELD[t]];
      if (v != null && !mongoose.isValidObjectId(v)) throw new ApiError(400, `The ${t} group of a course is not a valid id`);
    }
  }
  return courses;
}

/**
 * Applies one option (normally one returned by GET .../auto-arrange) to the whole draft.
 *   body { courses: [{ courseId, lectureGroup, tutorialGroup, labGroup }] }   group _ids, null when the offering has none
 * The body is NOT trusted: inside the transaction every rule is checked again, as in setCourseGroups:
 * each course of the draft exactly once, groups of that course's offering and of the right type, the offering
 * published, a group for every type the offering has, a free seat, and no clash anywhere in the week.
 * Seats: same group -> nothing, new -> assignSlot, different -> moveSlot, removed -> releaseSlot (services/seats.js).
 * ALL OR NOTHING: one transaction; if any check fails or a seat was just taken, no seat and no entry changes (409).
 * Replacing groups the student already has is allowed (the confirmation is the screen's job).
 * Returns { schedule } (same shape as getDraft) and `previous`: the groups each course had before, for Undo.
 */
export const applyAutoArrange = asyncHandler(async (req, res) => {
  const rows = readApplyBody(req.body);
  let previous = [];

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const schedule = await loadSchedule(req.params.scheduleId, req.user, session);
      assertDraft(schedule);
      const offerings = await loadOfferings(schedule, session);

      // every course of the draft exactly once, and nothing else
      const byCourse = new Map();
      for (const row of rows) {
        const entry = schedule.entries.find((e) => sameId(e.course, row.courseId));
        if (!entry) throw new ApiError(400, 'A course in the option is not in this draft. Refresh the options');
        if (byCourse.has(String(row.courseId))) throw new ApiError(400, 'A course appears twice in the option');
        byCourse.set(String(row.courseId), row);
      }
      const missing = schedule.entries.find((e) => !byCourse.has(String(e.course)));
      if (missing) {
        const code = offerings.get(String(missing.offering))?.course?.code ?? 'A course';
        throw new ApiError(400, `${code} is in the draft but not in the option. Refresh the options`);
      }

      // the groups of each course: right offering, right type, one for every type the offering has, a free seat
      const plan = []; // [{ entry, offering, code, next: { lecture, tutorial, lab } (group or null) }]
      for (const entry of schedule.entries) {
        const row = byCourse.get(String(entry.course));
        const offering = offerings.get(String(entry.offering));
        if (!offering) throw new ApiError(409, `A course in the draft has no offering any more, ${NO_LONGER}`);
        const code = offering.course.code;
        if (!offering.isPublished) throw new ApiError(409, `${code} is not published yet, ${NO_LONGER}`);
        const next = {};
        for (const t of SLOT_TYPES) {
          const needed = offering.groups.some((g) => g.type === t);
          const id = row[FIELD[t]] ?? null;
          if (id == null) {
            if (needed) throw new ApiError(400, `${code} needs a ${t} group`);
            next[t] = null;
            continue;
          }
          const g = offering.groups.find((x) => sameId(x._id, id));
          if (!g) throw new ApiError(400, `That ${t} group is not part of ${code}`);
          if (g.type !== t) throw new ApiError(400, `${code} ${g.type} ${g.groupNumber} is not a ${t} group`);
          const ownSeat = sameId(entry[FIELD[t]], g._id); // the student's own seat doesn't make it full for them
          if (!ownSeat && g.assignedCount >= g.maxCapacity) {
            throw new ApiError(409, `${code} ${t} ${g.groupNumber} is full (${g.assignedCount}/${g.maxCapacity} seats), ${NO_LONGER}`);
          }
          next[t] = g;
        }
        plan.push({ entry, offering, code, next });
      }

      // no clash anywhere in the week, including a course's own lecture / tutorial / lab
      const placed = []; // sessions already in the week, with a label (the shape clashesOf expects)
      for (const { code, next } of plan) {
        for (const t of SLOT_TYPES) {
          const g = next[t];
          if (!g) continue;
          const clash = clashesOf(g, placed)[0];
          if (clash) throw new ApiError(409, `${code} ${t} ${g.groupNumber}: ${clash}, ${NO_LONGER}`);
          for (const s of g.sessions) placed.push({ ...s, label: `${code} ${t} ${g.groupNumber}` });
        }
      }

      // seats, inside the same transaction: a 409 from seats.js (a seat just taken) rolls everything back
      previous = plan.map(({ entry, code }) => ({
        courseId: entry.course,
        code,
        lectureGroup: entry.lectureGroup ?? null,
        tutorialGroup: entry.tutorialGroup ?? null,
        labGroup: entry.labGroup ?? null,
      }));
      for (const { entry, offering, next } of plan) {
        for (const t of SLOT_TYPES) {
          const before = entry[FIELD[t]] ?? null;
          const after = next[t]?._id ?? null;
          if (sameId(before, after) || (before == null && after == null)) continue;
          try {
            if (before == null) await assignSlot({ offeringId: offering._id, groupId: after, session });
            else if (after == null) {
              // a group that no longer exists in the offering has no seat to give back
              if (offering.groups.some((g) => sameId(g._id, before))) await releaseSlot({ offeringId: offering._id, groupId: before, session });
            } else await moveSlot({ offeringId: offering._id, fromGroupId: before, toGroupId: after, session });
          } catch (err) {
            if (err instanceof ApiError && err.statusCode === 409) {
              // seats.js names the group: "CSEN 401 Lab 2 is full (30/30 seats). Choose another group"
              throw new ApiError(409, `${err.message.replace(/\. Choose another group$/, '')}, ${NO_LONGER}`);
            }
            throw err;
          }
          entry[FIELD[t]] = after;
        }
      }
      await schedule.save({ session });
    });
  } finally {
    await session.endSession();
  }

  const fresh = await loadSchedule(req.params.scheduleId, req.user);
  res.json({ schedule: shapeSchedule(fresh, await loadOfferings(fresh), await linkedRequests(fresh.entries)), previous });
});
