import { applyAutoArrange, fetchAutoArrange } from './api';
import { sampleApply, sampleAutoArrange } from './autoArrangeSample';

/** Sprint 3, Auto-arrange: the two calls the page uses, and the draft's groups in the API's shape. */

// TEMPORARY: set to false and delete autoArrangeSample.js once the auto-arrange endpoints are merged
export const USE_SAMPLE = true;

export const loadOptions = (schedule) => (USE_SAMPLE ? sampleAutoArrange(schedule) : fetchAutoArrange(schedule._id));

/** Saves a whole set of groups (an option, or the previous groups for Undo). Returns the updated schedule. */
export const applyGroups = (schedule, groups) => (USE_SAMPLE ? sampleApply(schedule, groups) : applyAutoArrange(schedule._id, groups));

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
