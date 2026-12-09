import { SchedulingPreference } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { SLOT_TYPES } from '../constants/enums.js';
import { findValidWeeks, rankWeeks } from '../services/m07-auto-arrange.js';
import { SCHEDULE_STATUS } from '../services/m09-schedule-rules.js'; // draft / ready_for_review / processed
import { loadSchedule, loadOfferings } from './m07-draft-groups.controller.js';

/**
 * MODULE 7, Sprint 2: AUTO-ARRANGE an advising student's DRAFT schedule.
 * Picks clash-free lecture / tutorial / lab groups for every course already in the draft (Module 6 decides the
 * courses), ranked by the student's scheduling preferences. The search and ranking are pure functions in
 * services/m07-auto-arrange.js; this file loads the data and checks who may use it.
 *
 *   GET /api/offerings/drafts/:scheduleId/auto-arrange    the best 3 options (read-only)
 *
 * Who: an Advisor (only their own advising students) or the Coordinator (everyone), like the manual
 * "Assign groups" flow in m07-draft-groups.controller.js (loadSchedule does the check).
 */

const FIELD = { lecture: 'lectureGroup', tutorial: 'tutorialGroup', lab: 'labGroup' };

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
