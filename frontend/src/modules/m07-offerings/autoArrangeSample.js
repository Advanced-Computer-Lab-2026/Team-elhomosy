import { DAYS, GUC_SLOTS } from '../../constants/enums';
import { overlaps } from '../m08-templates/schedule';
import { fetchCourseGroups } from './api';

/**
 * TEMPORARY, development only: stands in for GET /offerings/drafts/:scheduleId/auto-arrange until that endpoint is merged.
 * Delete this file and USE_SAMPLE in AutoArrangePanel.jsx then. It returns the agreed response shape with the draft's REAL
 * groups (clash-free, free seats), but ranks by three fixed wishes, not by the student's saved preferences.
 */

const TYPES = ['lecture', 'tutorial', 'lab'];
const MAX_WEEKS = 3000;

const WISHES = [
  { text: 'Thursday off', ok: (s) => !s.some((x) => x.day === 'Thursday') },
  { text: 'No 08:15 classes', ok: (s) => !s.some((x) => x.startTime === GUC_SLOTS[0].start) },
  { text: 'Tuesday afternoon free', ok: (s) => !s.some((x) => x.day === 'Tuesday' && x.startTime >= '15:45') },
];

/** Empty slots between the first and the last class of each day. */
const gapsOf = (sessions) =>
  DAYS.reduce((total, day) => {
    const at = [...new Set(sessions.filter((s) => s.day === day).map((s) => GUC_SLOTS.findIndex((g) => g.start === s.startTime)))].sort((a, b) => a - b);
    return total + (at.length ? at[at.length - 1] - at[0] + 1 - at.length : 0);
  }, 0);

export async function sampleAutoArrange(schedule) {
  const courses = await Promise.all(schedule.entries.map((e) => fetchCourseGroups(schedule._id, e.course._id)));
  const slots = courses
    .flatMap((c) => TYPES.map((type) => ({ course: c.course, type, all: c.groups.filter((g) => g.type === type) })))
    .filter((s) => s.all.length)
    .map((s) => ({ ...s, groups: s.all.filter((g) => !g.full) }))
    .sort((a, b) => a.groups.length - b.groups.length);

  const weeks = [];
  const search = (i, busy, picked) => {
    if (weeks.length >= MAX_WEEKS) return;
    if (i === slots.length) {
      weeks.push(picked);
      return;
    }
    for (const g of slots[i].groups) {
      if (g.sessions.some((s) => busy.some((b) => overlaps(s, b)))) continue;
      search(i + 1, [...busy, ...g.sessions], [...picked, { course: slots[i].course, type: slots[i].type, group: g }]);
    }
  };
  search(0, [], []);

  const ranked = weeks
    .map((week) => {
      const sessions = week.flatMap(({ course, type, group }) =>
        group.sessions.map((s) => ({ courseId: course._id, courseCode: course.code, type, groupNumber: group.groupNumber, day: s.day, startTime: s.startTime, endTime: s.endTime, room: s.room }))
      );
      const idOf = (courseId, type) => week.find((w) => w.course._id === courseId && w.type === type)?.group._id ?? null;
      return {
        satisfied: WISHES.filter((w) => w.ok(sessions)).map((w) => w.text),
        missed: WISHES.filter((w) => !w.ok(sessions)).map((w) => w.text),
        gaps: gapsOf(sessions),
        groups: courses.map(({ course }) => ({ courseId: course._id, lectureGroup: idOf(course._id, 'lecture'), tutorialGroup: idOf(course._id, 'tutorial'), labGroup: idOf(course._id, 'lab') })),
        sessions,
      };
    })
    .sort((a, b) => b.satisfied.length - a.satisfied.length || a.gaps - b.gaps);

  // three weeks that really differ: not the same wishes with the same gaps
  const seen = new Set();
  const options = [];
  for (const o of ranked) {
    const key = `${o.satisfied.join()}|${o.gaps}`;
    if (seen.has(key)) continue;
    seen.add(key);
    options.push(o);
    if (options.length === 3) break;
  }
  return { options, stoppedEarly: weeks.length >= MAX_WEEKS, reason: options.length ? null : 'These courses have no groups that fit together.' };
}
