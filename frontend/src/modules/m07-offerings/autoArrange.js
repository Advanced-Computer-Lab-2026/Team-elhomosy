import { applyAutoArrange, fetchAutoArrange, setCourseGroups } from './api';

/**
 * Sprint 3, Auto-arrange: the calls the page uses (Module 7's endpoints, controllers/m07-auto-arrange.controller.js),
 * turned into the shape the panel and the week grid read.
 *   option = { satisfied, missed, gaps, groups: [{ courseId, lectureGroup, tutorialGroup, labGroup }],
 *              sessions: [{ courseId, courseCode, type, groupNumber, day, startTime, endTime, room }] }
 */

const TYPES = ['lecture', 'tutorial', 'lab'];
const FIELDS = { lecture: 'lectureGroup', tutorial: 'tutorialGroup', lab: 'labGroup' };

/** One option of GET .../auto-arrange (courses with their chosen groups) in the panel's shape. */
const toOption = (o) => ({
  satisfied: o.satisfied,
  missed: o.missed,
  gaps: o.gaps,
  groups: o.courses.map((c) => ({ courseId: c.courseId, ...Object.fromEntries(TYPES.map((t) => [FIELDS[t], c[t]?._id ?? null])) })),
  sessions: o.courses.flatMap((c) =>
    TYPES.flatMap((t) =>
      (c[t]?.sessions ?? []).map((s) => ({ courseId: c.courseId, courseCode: c.code, type: t, groupNumber: c[t].groupNumber, day: s.day, startTime: s.startTime, endTime: s.endTime, room: s.room }))
    )
  ),
});

/** Up to three clash-free weeks, best first. Returns { options, rankedBy ('preferences' | 'gaps'), stoppedEarly, reason }. */
export async function loadOptions(schedule) {
  const data = await fetchAutoArrange(schedule._id);
  return { options: data.options.map(toOption), rankedBy: data.rankedBy, stoppedEarly: Boolean(data.partial), reason: data.reason };
}

/** Every course has a group of every type it needs (the only kind of set the apply endpoint accepts). */
const isComplete = (schedule, groups) =>
  schedule.entries.every((e) => {
    const g = groups.find((x) => x.courseId === e.course._id);
    return g && TYPES.every((t) => !e.needs?.[t] || g[FIELDS[t]]);
  });

/**
 * Undo back to a draft that had groups missing: the apply endpoint refuses that, so it goes course by course through
 * reqs 76-78's endpoint (which allows "no group"). Every changed course is freed first, so nothing clashes on the way.
 */
async function saveCourseByCourse(schedule, groups) {
  const before = new Map(groupsOf(schedule).map((g) => [g.courseId, g]));
  const changed = groups.filter((g) => Object.values(FIELDS).some((f) => g[f] !== before.get(g.courseId)?.[f]));
  const write = (g) => setCourseGroups(schedule._id, g.courseId, Object.fromEntries(Object.values(FIELDS).map((f) => [f, g[f]])));
  let updated = schedule;
  for (const g of changed) updated = await write({ courseId: g.courseId, lectureGroup: null, tutorialGroup: null, labGroup: null });
  for (const g of changed) updated = await write(g);
  return updated;
}

/** Saves a whole set of groups (an option, or the previous groups for Undo). Returns the updated schedule. */
export const applyGroups = (schedule, groups) => (isComplete(schedule, groups) ? applyAutoArrange(schedule._id, groups) : saveCourseByCourse(schedule, groups));

/** The draft's groups now: [{ courseId, lectureGroup, tutorialGroup, labGroup }] (null = not chosen). */
export const groupsOf = (schedule) =>
  schedule.entries.map((e) => ({ courseId: e.course._id, lectureGroup: e.lecture?._id ?? null, tutorialGroup: e.tutorial?._id ?? null, labGroup: e.lab?._id ?? null }));

/** Whether two sets of groups are the same, whatever the order of the courses. */
export const sameGroups = (a, b) => {
  const keyOf = (list) =>
    list
      .map((g) => [g.courseId, g.lectureGroup, g.tutorialGroup, g.labGroup].join())
      .sort()
      .join('|');
  return keyOf(a) === keyOf(b);
};
