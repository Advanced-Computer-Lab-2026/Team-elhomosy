import { SLOT_TYPES } from '../constants/enums.js';
import { sessionsOverlap } from './offeringRules.js';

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
