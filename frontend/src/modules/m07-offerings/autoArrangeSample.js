import { DAYS, GUC_SLOTS } from '../../constants/enums';
import { overlaps } from '../m08-templates/schedule';
import { fetchCourseGroups, setCourseGroups } from './api';

/**
 * TEMPORARY, development only: stands in for GET and PUT /offerings/drafts/:scheduleId/auto-arrange until they are merged.
 * Delete this file and USE_SAMPLE in autoArrange.js then.
 *   sampleAutoArrange  the agreed response with the draft's REAL groups (clash-free, free seats), but ranked by three fixed
 *                      wishes, not by the student's saved preferences
 *   sampleApply        REALLY saves, one course at a time through reqs 76-78's endpoint (the real one is a single transaction)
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

/** Why no week exists: a part with no free seat, or two parts that clash whichever groups are chosen. */
function whyNone(slots) {
  const label = (s) => `${s.course.code} ${s.type}`;
  const full = slots.find((s) => s.groups.length === 0);
  if (full) return `Every ${label(full)} group is full.`;
  const apart = (a, b) => a.groups.some((g) => b.groups.some((h) => !g.sessions.some((x) => h.sessions.some((y) => overlaps(x, y)))));
  for (let i = 0; i < slots.length; i++) {
    for (let j = i + 1; j < slots.length; j++) {
      if (!apart(slots[i], slots[j])) return `${label(slots[i])} clashes with ${label(slots[j])} in every group.`;
    }
  }
  return 'These courses have no groups that all fit together.';
}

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
  return { options, stoppedEarly: weeks.length >= MAX_WEEKS, reason: options.length ? null : whyNone(slots) };
}

const FIELDS = ['lectureGroup', 'tutorialGroup', 'labGroup'];

export async function sampleApply(schedule, groups) {
  const before = new Map(schedule.entries.map((e) => [e.course._id, { lectureGroup: e.lecture?._id ?? null, tutorialGroup: e.tutorial?._id ?? null, labGroup: e.lab?._id ?? null }]));
  const changed = groups.filter((g) => FIELDS.some((f) => g[f] !== before.get(g.courseId)?.[f]));
  const write = (courseId, g) => setCourseGroups(schedule._id, courseId, Object.fromEntries(FIELDS.map((f) => [f, g[f]])));
  const none = { lectureGroup: null, tutorialGroup: null, labGroup: null };
  const replace = async (list) => {
    let updated = schedule;
    // free every changed course first, so the new groups can't clash with the old ones on the way
    for (const g of list) await write(g.courseId, none);
    for (const g of list) updated = await write(g.courseId, g);
    return updated;
  };
  try {
    return await replace(changed);
  } catch (err) {
    await replace(changed.map((g) => ({ courseId: g.courseId, ...before.get(g.courseId) }))); // put the old groups back
    throw err;
  }
}
