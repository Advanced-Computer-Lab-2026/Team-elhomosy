import mongoose from 'mongoose';
import { StudentSchedule, CourseOffering, Term } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { escapeRegex, paging } from '../utils/query.js';
import { ROLES, SLOT_TYPES } from '../constants/enums.js';
import { sessionsOverlap } from '../services/offeringRules.js';
import { assignSlot, releaseSlot, moveSlot } from '../services/seats.js';
import { linkedRequests, staffEntryInfo } from '../services/extraHoursEntries.js'; // extra-hours courses, marked for staff

/**
 * MODULE 7, Sprint 2: choosing the lecture, tutorial and lab group of each course in an advising student's
 * DRAFT schedule (Module 6 decides which courses are in the draft; Module 7 decides which groups).
 * The draft is a StudentSchedule with kind 'advising' and status 'draft'.
 *
 *   req 75  GET /api/offerings/drafts/:scheduleId/courses/:courseId/groups   a course's groups with seats left and clashes
 *   req 76  PUT /api/offerings/drafts/:scheduleId/courses/:courseId/groups   assign (and change = 77, remove = 78)
 *           GET /api/offerings/drafts                and   GET /api/offerings/drafts/:scheduleId   (the page around it)
 *
 * Who: an Advisor (only their own advising students) or the Coordinator (everyone).
 * Seats are only ever changed through services/seats.js, inside ONE transaction together with the schedule,
 * so either everything is saved or nothing is, and two people can never take the same last seat.
 */

const TYPE = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };
const FIELD = { lecture: 'lectureGroup', tutorial: 'tutorialGroup', lab: 'labGroup' };
const sameId = (a, b) => a != null && b != null && String(a) === String(b);
const sessionText = (s) => `${s.day} ${s.startTime}-${s.endTime}`;

const STUDENT_FIELDS = 'fullName email student.studentId student.major student.currentSemester student.assignedAdvisor';

/** The advising schedule, if this user may work on it (an advisor only on their own students). */
export async function loadSchedule(scheduleId, user, session = null) {
  if (!mongoose.isValidObjectId(scheduleId)) throw new ApiError(404, 'Schedule not found');
  const schedule = await StudentSchedule.findById(scheduleId).populate('student', STUDENT_FIELDS).session(session);
  if (!schedule || schedule.kind !== 'advising') throw new ApiError(404, 'Schedule not found');
  if (user.role === ROLES.ADVISOR && !sameId(schedule.student?.student?.assignedAdvisor, user._id)) {
    throw new ApiError(403, 'You can only work on the schedules of your own advising students');
  }
  return schedule;
}

/** The offerings used by the schedule, by id (with course code / name / credit hours). */
export async function loadOfferings(schedule, session = null) {
  const ids = schedule.entries.map((e) => e.offering);
  const offerings = await CourseOffering.find({ _id: { $in: ids } }).populate('course', 'code name creditHours').session(session).lean();
  return new Map(offerings.map((o) => [String(o._id), o]));
}

/** Every session the student already attends, with a label, except the given course's own groups. */
function studentSessions(schedule, offerings, exceptCourseId) {
  const result = [];
  for (const e of schedule.entries) {
    if (sameId(e.course, exceptCourseId)) continue;
    const o = offerings.get(String(e.offering));
    if (!o) continue;
    for (const type of SLOT_TYPES) {
      const g = o.groups.find((x) => sameId(x._id, e[FIELD[type]]));
      if (g) for (const s of g.sessions) result.push({ ...s, label: `${o.course.code} ${TYPE[type].toLowerCase()} ${g.groupNumber}` });
    }
  }
  return result;
}

/** "Sunday 10:00-11:30 clashes with CSEN 703 lecture 1" for every overlap of `group` with `sessions`. */
export const clashesOf = (group, sessions) =>
  group.sessions.flatMap((s) => sessions.filter((t) => sessionsOverlap(s, t)).map((t) => `${sessionText(s)} clashes with ${t.label} (${sessionText(t)})`));

/** One course row of the draft: which group of each type is chosen, and whether anything is missing. */
function shapeEntry(entry, offering, linked = new Map()) {
  const row = {
    course: offering ? { _id: offering.course._id, code: offering.course.code, name: offering.course.name, creditHours: offering.course.creditHours } : { _id: entry.course },
    offering: offering ? { _id: offering._id, isPublished: offering.isPublished } : null,
    isMandatory: Boolean(entry.isMandatory),
    extraHours: staffEntryInfo(entry, linked), // "Pending extra hours · EH-0056 · <status>" (null for a normal course)
    needs: {},
    complete: true,
  };
  for (const type of SLOT_TYPES) {
    const needed = Boolean(offering?.groups.some((g) => g.type === type));
    const g = offering?.groups.find((x) => sameId(x._id, entry[FIELD[type]]));
    row.needs[type] = needed;
    row[type] = g ? { _id: g._id, groupNumber: g.groupNumber, sessions: g.sessions } : null;
    if (needed && !g) row.complete = false;
  }
  return row;
}

export function shapeSchedule(schedule, offerings, linked) {
  const s = schedule.student;
  const entries = schedule.entries.map((e) => shapeEntry(e, offerings.get(String(e.offering)), linked));
  return {
    _id: schedule._id,
    status: schedule.status,
    term: schedule.term,
    student: { _id: s._id, fullName: s.fullName, email: s.email, studentId: s.student?.studentId, major: s.student?.major, semester: s.student?.currentSemester },
    entries,
    completeCourses: entries.filter((e) => e.complete).length,
    updatedAt: schedule.updatedAt,
  };
}

// ---------------------------------------------------------------- GET /api/offerings/drafts

/**
 * Advising drafts to work on, for the chosen term (current term by default).
 *   GET /api/offerings/drafts?term=&search=&page=&limit=     search: student name or ID
 * An Advisor sees only their own students' drafts; the Coordinator sees all.
 */
export const listDrafts = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paging(req.query);
  const term = req.query.term ? await Term.findById(req.query.term) : await Term.findOne({ isCurrent: true });
  if (!term) throw new ApiError(404, 'Term not found');

  let schedules = await StudentSchedule.find({ term: term._id, kind: 'advising', status: 'draft' }).populate('student', STUDENT_FIELDS).sort({ updatedAt: -1 });
  if (req.user.role === ROLES.ADVISOR) schedules = schedules.filter((s) => sameId(s.student?.student?.assignedAdvisor, req.user._id));
  const search = (req.query.search ?? '').trim();
  if (search) {
    const re = new RegExp(escapeRegex(search), 'i');
    schedules = schedules.filter((s) => re.test(s.student?.fullName ?? '') || re.test(s.student?.student?.studentId ?? ''));
  }

  const pageItems = schedules.slice(skip, skip + limit);
  const offerings = await CourseOffering.find({ _id: { $in: pageItems.flatMap((s) => s.entries.map((e) => e.offering)) } }).populate('course', 'code name creditHours').lean();
  const byId = new Map(offerings.map((o) => [String(o._id), o]));
  const items = pageItems.map((s) => {
    const shaped = shapeSchedule(s, byId);
    return { _id: shaped._id, student: shaped.student, courseCount: shaped.entries.length, completeCourses: shaped.completeCourses, updatedAt: shaped.updatedAt };
  });
  res.json({ items, total: schedules.length, page, limit, term: { _id: term._id, name: term.name } });
});

// ---------------------------------------------------------------- GET /api/offerings/drafts/:scheduleId

/** One draft: the student and every course with its chosen lecture / tutorial / lab group. */
export const getDraft = asyncHandler(async (req, res) => {
  const schedule = await loadSchedule(req.params.scheduleId, req.user);
  res.json({ schedule: shapeSchedule(schedule, await loadOfferings(schedule), await linkedRequests(schedule.entries)) });
});

// ---------------------------------------------------------------- GET .../courses/:courseId/groups   (req 75)

/**
 * Req 75: a course's lecture, tutorial and lab groups for this student, with seats left, which one is chosen now,
 * and any clash with the student's OTHER classes. Full or clashing groups are still listed (marked), so the
 * Advisor sees why they can't be chosen.
 */
export const listCourseGroups = asyncHandler(async (req, res) => {
  const schedule = await loadSchedule(req.params.scheduleId, req.user);
  const entry = schedule.entries.find((e) => sameId(e.course, req.params.courseId));
  if (!entry) throw new ApiError(404, 'This course is not in the draft');
  const offerings = await loadOfferings(schedule);
  const offering = offerings.get(String(entry.offering));
  if (!offering) throw new ApiError(404, 'Offering not found');
  const others = studentSessions(schedule, offerings, entry.course);

  const order = { lecture: 0, tutorial: 1, lab: 2 };
  const groups = [...offering.groups]
    .sort((a, b) => order[a.type] - order[b.type] || a.groupNumber - b.groupNumber)
    .map((g) => {
      const isCurrent = sameId(entry[FIELD[g.type]], g._id);
      return {
        _id: g._id,
        type: g.type,
        groupNumber: g.groupNumber,
        sessions: g.sessions,
        maxCapacity: g.maxCapacity,
        assignedCount: g.assignedCount,
        remainingCapacity: Math.max(0, g.maxCapacity - g.assignedCount),
        isCurrent,
        full: !isCurrent && g.assignedCount >= g.maxCapacity, // the student's own seat doesn't make it "full" for them
        clashes: clashesOf(g, others),
      };
    });

  res.json({
    scheduleStatus: schedule.status,
    course: { _id: offering.course._id, code: offering.course.code, name: offering.course.name },
    offering: { _id: offering._id, isPublished: offering.isPublished },
    current: { lectureGroup: entry.lectureGroup, tutorialGroup: entry.tutorialGroup, labGroup: entry.labGroup },
    groups,
  });
});

// ---------------------------------------------------------------- PUT .../courses/:courseId/groups   (reqs 76, 77, 78)

/**
 * Req 76 (and 77 change, 78 remove): set this course's groups in the draft.
 *   body { lectureGroup?, tutorialGroup?, labGroup? }   a group _id, or null to remove it; leave a key out to keep it
 * A new group TAKES a seat, a different group MOVES the seat, null GIVES IT BACK.
 * Refused: a schedule that is not a draft, an unpublished offering, a group of the wrong type or another offering,
 * any overlap (between this course's groups or with the student's other classes), and a full group.
 * Everything happens in one transaction: if any step fails, no seat and nothing in the schedule changes.
 */
export const setCourseGroups = asyncHandler(async (req, res) => {
  const body = req.body ?? {};
  const keys = SLOT_TYPES.filter((t) => Object.prototype.hasOwnProperty.call(body, FIELD[t]));
  if (keys.length === 0) throw new ApiError(400, 'Send at least one of lectureGroup, tutorialGroup, labGroup');
  for (const t of keys) {
    const v = body[FIELD[t]];
    if (v !== null && !mongoose.isValidObjectId(v)) throw new ApiError(400, `${TYPE[t]} group is not a valid id`);
  }

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const schedule = await loadSchedule(req.params.scheduleId, req.user, session);
      if (schedule.status !== 'draft') {
        throw new ApiError(409, 'Only a draft schedule can be changed here. Once it is ready for the student, changes go through slot-change requests');
      }
      const entry = schedule.entries.find((e) => sameId(e.course, req.params.courseId));
      if (!entry) throw new ApiError(404, 'This course is not in the draft');
      const offerings = await loadOfferings(schedule, session);
      const offering = offerings.get(String(entry.offering));
      if (!offering) throw new ApiError(404, 'Offering not found');
      const code = offering.course.code;
      if (!offering.isPublished) throw new ApiError(409, `${code} is not published yet, so its groups can't be assigned`);

      // what this course will have after the change
      const next = {};
      for (const t of SLOT_TYPES) next[t] = keys.includes(t) ? body[FIELD[t]] : entry[FIELD[t]];
      const chosen = {};
      for (const t of SLOT_TYPES) {
        if (next[t] == null) continue;
        const g = offering.groups.find((x) => sameId(x._id, next[t]));
        if (!g) throw new ApiError(400, `That ${TYPE[t].toLowerCase()} group is not part of ${code}`);
        if (g.type !== t) throw new ApiError(400, `${TYPE[g.type]} ${g.groupNumber} is not a ${TYPE[t].toLowerCase()} group`);
        chosen[t] = g;
      }

      // no overlaps: between this course's own groups, and with the student's other classes
      const others = studentSessions(schedule, offerings, entry.course);
      const picked = Object.entries(chosen);
      for (const [t, g] of picked) {
        const clash = clashesOf(g, others)[0];
        if (clash) throw new ApiError(409, `${code} ${TYPE[t].toLowerCase()} ${g.groupNumber}: ${clash}`);
      }
      for (let i = 0; i < picked.length; i++) {
        for (let j = i + 1; j < picked.length; j++) {
          const [ta, a] = picked[i];
          const [tb, b] = picked[j];
          if (a.sessions.some((s) => b.sessions.some((x) => sessionsOverlap(s, x)))) {
            throw new ApiError(409, `${code} ${TYPE[ta].toLowerCase()} ${a.groupNumber} and ${TYPE[tb].toLowerCase()} ${b.groupNumber} are at the same time`);
          }
        }
      }

      // seats: take, move or give back, inside the same transaction
      for (const t of keys) {
        const before = entry[FIELD[t]];
        const after = next[t];
        if (sameId(before, after) || (before == null && after == null)) continue;
        if (before == null) await assignSlot({ offeringId: offering._id, groupId: after, session });
        else if (after == null) await releaseSlot({ offeringId: offering._id, groupId: before, session });
        else await moveSlot({ offeringId: offering._id, fromGroupId: before, toGroupId: after, session });
        entry[FIELD[t]] = after;
      }
      await schedule.save({ session });
    });
  } finally {
    await session.endSession();
  }

  const fresh = await loadSchedule(req.params.scheduleId, req.user);
  res.json({ schedule: shapeSchedule(fresh, await loadOfferings(fresh), await linkedRequests(fresh.entries)) });
});