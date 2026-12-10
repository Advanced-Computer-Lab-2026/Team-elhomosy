import { GUC_SLOTS, SLOT_TYPES } from '../constants/enums.js';
import { PREFERENCE_KEYS } from '../models/SchedulingPreference.js'; // the list only: nothing here touches the database
import { sessionsOverlap, toMinutes } from './offeringRules.js';

/**
 * MODULE 7, Sprint 2: AUTO-ARRANGE for an advising student's DRAFT schedule.
 * Finds clash-free lecture / tutorial / lab groups for EVERY course already in the draft (Module 6 decides which
 * courses; auto-arrange only picks their groups, it never adds or removes a course).
 *
 * Everything here is a PURE function (no database, no req/res), like offeringRules.js, so it can be unit tested
 * without a database (backend/test/m07-auto-arrange.test.js). controllers/m07-auto-arrange.controller.js loads the
 * data and calls these.
 *
 * Shapes:
 *   course = { courseId, code, offering }   offering = { _id, isPublished, groups[] } (see models/CourseOffering.js)
 *   week   = [{ courseId, code, offeringId, lecture, tutorial, lab }]   one row per course, in the input order;
 *            each type is the chosen group, or null when the offering has no group of that type
 *
 * RANKING (rankWeeks) against the student's SchedulingPreference for the term (Module 8, req 57).
 * Every preference ITEM is either met or missed:
 *   desiredDaysOff       each day   = one item, met if the week has no session that day             "Thursday off"
 *   avoidedDays          each day   = one item, met if the week has no session that day             "No classes on Saturday"
 *   preferredDays        each day   = one item, met if the week has at least one session that day   "Classes on Sunday"
 *   avoidedTimeRanges    each range = one item, met if no session overlaps it                       "No classes before 10:00"
 *                        (day 'Any' = every day; back-to-back is not an overlap)
 *   preferredTimeRanges  each range = one item, met if every session on that day (every day for 'Any') lies inside it
 *                        (a day without classes counts as met)                                      "Classes between 10:00 and 15:15"
 *   preferredGroups      each group number = one item, met if at least one chosen group has that number   "Group 3"
 * Weight of an item = its kind's place in priorityOrder (most important first):
 *   weight = (number of kinds + 1) - index, so with 6 kinds the first listed weighs 7, the 6th weighs 2;
 *   a kind not listed in priorityOrder weighs 1 (the lowest).
 * score = sum of the weights of the met items. Higher score first; on a tie, fewer gaps first; then search order.
 * gaps  = free GUC periods (GUC_SLOTS) between two classes on the same day, summed over the week.
 * No preferences (no document, or every list empty): every score is 0 and the weeks are ranked by fewest gaps
 * only (rankedBy: 'gaps', so the screen can say "Ranked by fewest gaps"); otherwise rankedBy: 'preferences'.
 */

export const DEFAULT_LIMIT = 1000; // weeks to collect before ranking
export const DEFAULT_TIME_LIMIT_MS = 2000;

const groupLabel = (code, g) => `${code} ${g.type} ${g.groupNumber}`;
const hasFreeSeat = (g) => g.assignedCount < g.maxCapacity;
const groupsClash = (a, b) => a.sessions.some((s) => b.sessions.some((t) => sessionsOverlap(s, t)));

/** "A", "A or B", "A, B or C", "A, B, C or 2 more" */
function listOr(labels) {
  const shown = labels.slice(0, 3);
  if (labels.length > 3) return `${shown.join(', ')} or ${labels.length - 3} more`;
  if (shown.length === 1) return shown[0];
  return `${shown.slice(0, -1).join(', ')} or ${shown[shown.length - 1]}`;
}

const noWeek = (reason) => ({ weeks: [], partial: false, reason });

/**
 * Every clash-free week, up to `limit`.
 *   courses       the draft's courses (see shapes above)
 *   heldGroupIds  group _ids the student holds now: such a group counts as available even when full (their own seat)
 *   options       { limit, timeLimitMs }
 * Returns { weeks, partial, reason }
 *   partial  true when the time limit stopped the search: `weeks` is the best found so far
 *   reason   why there is no week (names the blocking course), otherwise null
 *
 * Rules: only published offerings; one group of each type the offering has; only groups with a free seat (or held);
 * no two sessions of the week overlap, including a course's own lecture / tutorial / lab.
 * Search: one component (course + type) at a time, the one with the FEWEST choices first, and a branch is dropped
 * as soon as a group clashes with one already chosen (backtracking).
 */
export function findValidWeeks(courses, heldGroupIds = [], { limit = DEFAULT_LIMIT, timeLimitMs = DEFAULT_TIME_LIMIT_MS } = {}) {
  if (!courses.length) return noWeek('The draft has no courses yet');
  const held = new Set([...heldGroupIds].filter((id) => id != null).map(String));

  for (const c of courses) {
    if (!c.offering) return noWeek(`${c.code} has no offering this term`);
    if (!c.offering.isPublished) return noWeek(`${c.code} is not published yet`);
  }

  // the components: one per course + type the offering has, with the groups the student can take
  const components = [];
  courses.forEach((c, course) => {
    for (const type of SLOT_TYPES) {
      const all = c.offering.groups.filter((g) => g.type === type);
      if (!all.length) continue; // e.g. no lab groups: this course needs no lab
      const groups = all.filter((g) => hasFreeSeat(g) || held.has(String(g._id))).sort((a, b) => a.groupNumber - b.groupNumber);
      components.push({ course, code: c.code, type, groups });
    }
  });
  const full = components.find((k) => k.groups.length === 0);
  if (full) return noWeek(`${full.code}: all ${full.type} groups are full`);
  components.sort((a, b) => a.groups.length - b.groups.length); // fewest choices first (stable)

  const started = Date.now();
  const weeks = [];
  const chosen = []; // [{ group, label }] on the current branch
  const pick = courses.map(() => ({ lecture: null, tutorial: null, lab: null }));
  const deadEnds = new Map(); // component index -> { count, labels } : every group of it clashed
  let partial = false;

  const snapshot = () =>
    courses.map((c, i) => ({ courseId: c.courseId, code: c.code, offeringId: c.offering._id, ...pick[i] }));

  // returns true to stop the whole search (limit reached or out of time)
  function search(i) {
    if (Date.now() - started >= timeLimitMs) {
      partial = true;
      return true;
    }
    if (i === components.length) {
      weeks.push(snapshot());
      return weeks.length >= limit;
    }
    const k = components[i];
    const blockers = [];
    let fits = false;
    for (const g of k.groups) {
      const clash = chosen.find((c) => groupsClash(g, c.group));
      if (clash) {
        blockers.push(clash.label);
        continue;
      }
      fits = true;
      chosen.push({ group: g, label: groupLabel(k.code, g) });
      pick[k.course][k.type] = g;
      const stop = search(i + 1);
      chosen.pop();
      pick[k.course][k.type] = null;
      if (stop) return true;
    }
    if (!fits) {
      const d = deadEnds.get(i) ?? { count: 0, labels: new Set() };
      d.count += 1;
      blockers.forEach((l) => d.labels.add(l));
      deadEnds.set(i, d);
    }
    return false;
  }

  if (limit > 0) search(0);

  let reason = null;
  if (!weeks.length) {
    if (partial) {
      reason = `No clash-free week was found within ${timeLimitMs / 1000} seconds. Try again or assign some groups by hand`;
    } else if (deadEnds.size) {
      // the component that got stuck most often (the deeper one on a tie) is the blocking one
      const [index, d] = [...deadEnds].sort((a, b) => b[1].count - a[1].count || b[0] - a[0])[0];
      const k = components[index];
      reason = `${k.code} ${k.type}: every free ${k.type} group clashes with ${listOr([...d.labels])}`;
    }
  }
  return { weeks, partial, reason };
}

// ---------------------------------------------------------------- ranking by the student's preferences

export const TOP_OPTIONS = 3;
const DAY_START = toMinutes(GUC_SLOTS[0].start); // 08:15
const DAY_END = toMinutes(GUC_SLOTS[GUC_SLOTS.length - 1].end); // 17:15

const onDay = (range, s) => range.day === 'Any' || range.day == null || range.day === s.day;
const dayText = (range) => (range.day && range.day !== 'Any' ? ` on ${range.day}` : '');
const overlapsRange = (s, range) => toMinutes(s.startTime) < toMinutes(range.end) && toMinutes(range.start) < toMinutes(s.endTime);
const insideRange = (s, range) => toMinutes(s.startTime) >= toMinutes(range.start) && toMinutes(s.endTime) <= toMinutes(range.end);

function avoidedRangeText(r) {
  if (toMinutes(r.start) <= DAY_START) return `No classes before ${r.end}${dayText(r)}`;
  if (toMinutes(r.end) >= DAY_END) return `No classes after ${r.start}${dayText(r)}`;
  return `No classes ${r.start}-${r.end}${dayText(r)}`;
}

/** Every preference item, with its weight and a met(week) test (rules at the top of this file). */
export function preferenceItems(preference) {
  if (!preference) return [];
  const order = preference.priorityOrder ?? [];
  const weightOf = (kind) => (order.includes(kind) ? PREFERENCE_KEYS.length + 1 - order.indexOf(kind) : 1);
  const item = (kind, text, met) => ({ kind, text, weight: weightOf(kind), met });
  const list = (kind) => preference[kind] ?? [];

  return [
    ...list('desiredDaysOff').map((d) => item('desiredDaysOff', `${d} off`, (w) => !w.days.has(d))),
    ...list('avoidedDays').map((d) => item('avoidedDays', `No classes on ${d}`, (w) => !w.days.has(d))),
    ...list('preferredDays').map((d) => item('preferredDays', `Classes on ${d}`, (w) => w.days.has(d))),
    ...list('avoidedTimeRanges').map((r) =>
      item('avoidedTimeRanges', avoidedRangeText(r), (w) => !w.sessions.some((s) => onDay(r, s) && overlapsRange(s, r)))
    ),
    ...list('preferredTimeRanges').map((r) =>
      item('preferredTimeRanges', `Classes between ${r.start} and ${r.end}${dayText(r)}`, (w) => w.sessions.filter((s) => onDay(r, s)).every((s) => insideRange(s, r)))
    ),
    ...list('preferredGroups').map((n) => item('preferredGroups', `Group ${n}`, (w) => w.groups.some((g) => g.groupNumber === n))),
  ];
}

/** Free GUC periods between two classes on the same day, over the whole week. */
export function countGaps(sessions) {
  let gaps = 0;
  const byDay = new Map();
  for (const s of sessions) byDay.set(s.day, [...(byDay.get(s.day) ?? []), s]);
  for (const [day, list] of byDay) {
    const first = Math.min(...list.map((s) => toMinutes(s.startTime)));
    const last = Math.max(...list.map((s) => toMinutes(s.endTime)));
    for (const slot of GUC_SLOTS) {
      const period = { day, startTime: slot.start, endTime: slot.end };
      const between = toMinutes(slot.start) >= first && toMinutes(slot.end) <= last;
      if (between && !list.some((s) => sessionsOverlap(s, period))) gaps += 1;
    }
  }
  return gaps;
}

/**
 * Scores every week against the preference and returns the best `top` (3 by default).
 * Returns { options, rankedBy }, each option = { courses (the week's rows), score, gaps, metCount, totalCount,
 * satisfied: ['Thursday off', ...], missed: [...] }.
 */
export function rankWeeks(weeks, preference, { top = TOP_OPTIONS } = {}) {
  const items = preferenceItems(preference);
  const rankedBy = items.length ? 'preferences' : 'gaps';

  const scored = weeks.map((week, index) => {
    const groups = week.flatMap((row) => SLOT_TYPES.map((t) => row[t]).filter(Boolean));
    const sessions = groups.flatMap((g) => g.sessions);
    const facts = { groups, sessions, days: new Set(sessions.map((s) => s.day)) };
    const met = items.filter((it) => it.met(facts));
    const missed = items.filter((it) => !met.includes(it));
    return {
      index,
      courses: week,
      score: met.reduce((sum, it) => sum + it.weight, 0),
      gaps: countGaps(sessions),
      metCount: met.length,
      totalCount: items.length,
      satisfied: met.map((it) => it.text),
      missed: missed.map((it) => it.text),
    };
  });

  scored.sort((a, b) => b.score - a.score || a.gaps - b.gaps || a.index - b.index);
  return { options: scored.slice(0, top).map(({ index, ...option }) => option), rankedBy };
}
