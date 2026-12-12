import { CourseOffering, ScheduleTemplate, StudentSchedule, SwapRequest, SWAP_STATUSES } from '../../models/index.js';
import { studyGroupLabel } from '../../controllers/m08-templates.controller.js';
import { ApiError } from '../../utils/ApiError.js';
import { findCurrentTerm } from '../../services/termDeadlines.js';
import { TEACHING_DAYS, deadlineView, slotOf } from './studentContext.js';

/**
 * "Hey Slotify" swap helper for NORMAL students (Person A, reqs 34, 35). Read-only: it only shows groups; the student
 * sends the request on Swap groups.
 */

/**
 * Copy of swapContext in controllers/m08-templates.controller.js; keep in sync.
 * The study groups a normal student could move to: same term, published, same major and semester as their group, not
 * their own group, and EXACTLY the same set of courses as their schedule (req 34).
 */
async function swapContext(studentId, term) {
  const schedule = await StudentSchedule.findOne({ student: studentId, term: term._id, kind: 'standard', template: { $ne: null } })
    .populate('template', 'major semester groupNumber studyGroup')
    .lean();
  if (!schedule?.template) return { schedule: null, eligible: [] };
  const mine = new Set(schedule.entries.map((e) => String(e.course)));
  const sameCourses = (t) => t.entries.length === mine.size && t.entries.every((e) => mine.has(String(e.course)));
  const candidates = await ScheduleTemplate.find({
    term: term._id,
    isPublished: true,
    major: schedule.template.major,
    semester: schedule.template.semester,
    _id: { $ne: schedule.template._id },
  })
    .sort({ groupNumber: 1 })
    .lean();
  return { schedule, eligible: candidates.filter(sameCourses) };
}

// ---------------------------------------------------------------- the shape of a group's week (pure)

const FIELDS = ['lectureGroup', 'tutorialGroup', 'labGroup'];

/**
 * A study group's week: { studyGroup, groupNumber, days: { Sunday: { first, last } }, daysOff, teachingDays, firstSlot,
 * lastSlot }. firstSlot = the EARLIEST first class of any day; lastSlot = the LATEST last class of any day.
 *   sessions: [{ day, startTime }]
 */
export function groupShape(group, sessions) {
  const days = {};
  for (const s of sessions) {
    const slot = slotOf(s.startTime);
    if (!slot) continue;
    const d = (days[s.day] ??= { first: slot, last: slot });
    d.first = Math.min(d.first, slot);
    d.last = Math.max(d.last, slot);
  }
  const teaching = TEACHING_DAYS.filter((d) => days[d]);
  return {
    studyGroup: group.studyGroup,
    groupNumber: group.groupNumber,
    days,
    daysOff: TEACHING_DAYS.filter((d) => !days[d]),
    teachingDays: teaching.length,
    firstSlot: teaching.length ? Math.min(...teaching.map((d) => days[d].first)) : null,
    lastSlot: teaching.length ? Math.max(...teaching.map((d) => days[d].last)) : null,
  };
}

/**
 * Filters (all optional, combined with AND):
 *   wantDayOff = 'Thursday'  no class that day
 *   startAfter = N           the FIRST class of EVERY day is at slot N or later
 *   endBefore  = N           the LAST class of EVERY day is at slot N or earlier
 *   fewestDays = true        sorted by number of teaching days (then latest start, then group number)
 */
export function filterGroups(shapes, { wantDayOff, startAfter, endBefore, fewestDays } = {}) {
  let list = shapes.filter((g) => {
    if (wantDayOff && !g.daysOff.includes(wantDayOff)) return false;
    const days = Object.values(g.days);
    if (startAfter && days.some((d) => d.first < startAfter)) return false;
    if (endBefore && days.some((d) => d.last > endBefore)) return false;
    return true;
  });
  list = [...list].sort((a, b) =>
    fewestDays
      ? a.teachingDays - b.teachingDays || (b.firstSlot ?? 0) - (a.firstSlot ?? 0) || a.groupNumber - b.groupNumber
      : startAfter
        ? (b.firstSlot ?? 0) - (a.firstSlot ?? 0) || a.groupNumber - b.groupNumber
        : endBefore
          ? (a.lastSlot ?? 0) - (b.lastSlot ?? 0) || a.groupNumber - b.groupNumber
          : a.groupNumber - b.groupNumber
  );
  return list;
}

// ---------------------------------------------------------------- loader

async function sessionsOf(template) {
  const offerings = await CourseOffering.find({ _id: { $in: template.entries.map((e) => e.offering) } }).select('groups').lean();
  const byId = new Map(offerings.map((o) => [String(o._id), o]));
  const out = [];
  for (const e of template.entries) {
    const o = byId.get(String(e.offering));
    for (const f of FIELDS) {
      const g = e[f] && o?.groups.find((x) => String(x._id) === String(e[f]));
      for (const s of g?.sessions ?? []) out.push({ day: s.day, startTime: s.startTime });
    }
  }
  return out;
}

/**
 * For the logged-in normal student: { blocked: null | 'open_request' | 'deadline_passed' | 'no_group', message, current,
 * groups (filtered shapes), total, swapDeadline }.
 */
export async function swapOptions(user, filters) {
  const term = await findCurrentTerm().lean();
  if (!term) return { blocked: 'no_term', message: 'No current term is set yet.', current: null, groups: [], total: 0 };
  const deadline = deadlineView(term, 'swap');
  const open = await SwapRequest.findOne({ student: user._id, term: term._id, status: SWAP_STATUSES.OPEN }).select('desiredGroups').lean();
  const { schedule, eligible } = await swapContext(user._id, term);
  if (!schedule) return { blocked: 'no_group', message: 'You are not in a study group yet, so there is nothing to swap. The Coordinator assigns study groups.', current: null, groups: [], total: 0, swapDeadline: deadline };

  const mine = await ScheduleTemplate.findById(schedule.template._id).lean();
  const current = groupShape({ ...mine, studyGroup: mine.studyGroup || studyGroupLabel(mine) }, await sessionsOf(mine));
  const shapes = await Promise.all(eligible.map(async (t) => groupShape({ ...t, studyGroup: t.studyGroup || studyGroupLabel(t) }, await sessionsOf(t))));
  const groups = filterGroups(shapes, filters);

  let blocked = null;
  let message = null;
  if (open) {
    blocked = 'open_request';
    message = `You already have an Open swap request (to ${(open.desiredGroups ?? []).map((g) => g.studyGroup).join(', ')}): only one active request is allowed (req 35). Withdraw it on Swap groups before asking for another.`;
  } else if (!deadline.open) {
    blocked = 'deadline_passed';
    message = `Swaps closed on ${deadline.label}.`;
  }
  return { blocked, message, current, groups, total: shapes.length, swapDeadline: deadline };
}

// ---------------------------------------------------------------- the proposal (confirm-by-yes)

/** The real consequence of sending a swap request (createSwapRequestFor in m08; reqs 35-39), for the confirm card. */
export function swapConsequence(deadlineLabel) {
  return [
    'Your request becomes Open and your status becomes "Swap Request Open"; you get a "Swap request sent" notification.',
    'Nothing changes in your schedule yet: you move only if a student in one of these groups, who has asked for your group, accepts it (reqs 36, 37); then you exchange groups.',
    "You can withdraw it on Swap groups until it's accepted.",
    `It expires at the swap deadline${deadlineLabel ? ` (${deadlineLabel})` : ''} if nobody accepts it.`,
  ].join(' ');
}

/** Pure: a group's week in one line ("7CS2: Thursday off, slots 1–4"). */
export const shapeLine = (g) => `${g.studyGroup}: ${g.daysOff.length ? `${g.daysOff.join(', ')} off` : 'no day off'}, slots ${g.firstSlot ?? '-'}–${g.lastSlot ?? '-'}`;

/** Pure: the confirm-card rows. */
export function swapChanges(current, desired, deadlineLabel) {
  return [
    { label: 'Current group', before: shapeLine(current), after: `${current.studyGroup} (until a swap is accepted)` },
    { label: 'Desired groups', before: 'none', after: desired.map(shapeLine).join(' · ') },
    { label: 'What happens', before: 'No swap request', after: swapConsequence(deadlineLabel) },
  ];
}

/**
 * Builds a swap-request PROPOSAL for the logged-in normal student (nothing is sent): maps the chosen group numbers to
 * the eligible study groups, runs the Swap groups page's own checks (swapRequestChecks in m08, read-only), and returns
 * { templateIds, changes, current, desired, deadlineLabel }. Throws the page's ApiErrors (400 / 403 / 409).
 */
export async function buildSwapProposal(user, groupNumbers, checks) {
  const term = await findCurrentTerm().lean();
  if (!term) throw new ApiError(409, 'No current term is set yet');
  const { schedule, eligible } = await swapContext(user._id, term);
  if (!schedule) throw new ApiError(400, "You're not in a study group yet, so there is nothing to swap");
  const byNumber = new Map(eligible.map((t) => [t.groupNumber, t]));
  const own = schedule.template.groupNumber;
  const wrong = groupNumbers.filter((n) => !byNumber.has(n));
  if (wrong.length) {
    const label = (n) => `${schedule.template.semester}${schedule.template.major}${n}`;
    throw new ApiError(
      400,
      wrong.includes(own)
        ? `${label(own)} is your own group`
        : `${wrong.map(label).join(', ')} ${wrong.length === 1 ? 'is' : 'are'} not a group you can swap to (exactly your courses, req 34). You can choose: ${[...byNumber.keys()].map(label).join(', ') || 'none'}`
    );
  }
  const templateIds = groupNumbers.map((n) => String(byNumber.get(n)._id));
  await checks(user, templateIds); // the page's own rules: deadline, processed group, no Open request, every group eligible
  const mine = await ScheduleTemplate.findById(schedule.template._id).lean();
  const current = groupShape({ ...mine, studyGroup: mine.studyGroup || studyGroupLabel(mine) }, await sessionsOf(mine));
  const desired = await Promise.all(groupNumbers.map(async (n) => {
    const t = byNumber.get(n);
    return groupShape({ ...t, studyGroup: t.studyGroup || studyGroupLabel(t) }, await sessionsOf(t));
  }));
  const deadlineLabel = deadlineView(term, 'swap').label;
  return { templateIds, current, desired, deadlineLabel, changes: swapChanges(current, desired, deadlineLabel) };
}


// ---------------------------------------------------------------- withdraw (req 39) and accept (reqs 36, 37), phase 4c / 4d
// The page's own functions come in as `deps` (m08-templates.controller.js: swapTermState, availableSwapsFor,
// completeSwapChecks; all read-only), so this file never reaches a function that writes.

const labelKey = (s) => String(s ?? '').toLowerCase().replace(/\s+/g, '');

/** The student's current group's week (groupShape), or null without a group. */
async function currentShape(user, term) {
  const { schedule } = await swapContext(user._id, term);
  if (!schedule) return null;
  const mine = await ScheduleTemplate.findById(schedule.template._id).lean();
  return groupShape({ ...mine, studyGroup: mine.studyGroup || studyGroupLabel(mine) }, await sessionsOf(mine));
}

/** Pure: the sessions of a presented schedule (availableSwapsFor items' `schedule`: entries with lecture / tutorial / lab parts). */
export const sessionsOfEntries = (entries) =>
  (entries ?? []).flatMap((e) => FIELDS.flatMap((f) => (e[f]?.sessions ?? []).map((s) => ({ day: s.day, startTime: s.startTime }))));

/**
 * The withdraw PROPOSAL (nothing changes): the student's own Open request this term. -> null when there is none, else
 * { requestId, sentence, changes }. Throws 403 after the swap deadline (the page has already expired the request).
 */
export async function buildWithdrawProposal(user, { swapTermState }) {
  const { term, open } = await swapTermState();
  const label = deadlineView(term, 'swap').label;
  if (!open) throw new ApiError(403, `Swaps closed on ${label}: an Open request expires at the deadline, so there is nothing to withdraw`);
  const request = await SwapRequest.findOne({ student: user._id, term: term._id, status: SWAP_STATUSES.OPEN }).select('currentGroup desiredGroups').lean();
  if (!request) return null;
  const desired = (request.desiredGroups ?? []).map((g) => g.studyGroup).join(', ');
  const sentence = `Your request to move from ${request.currentGroup.studyGroup} to ${desired} will be Withdrawn. You can send a new one until ${label}.`;
  return {
    requestId: String(request._id),
    sentence,
    changes: [
      { label: 'Your swap request', before: `Open: ${request.currentGroup.studyGroup} → ${desired}`, after: 'Withdrawn' },
      { label: 'What happens', before: 'Nothing changes in your schedule', after: sentence },
    ],
  };
}

/**
 * The two-way matches the page shows under Requests for my group (req 36), WITHOUT anyone's identity: per match only the
 * requester's group, its week and the groups they asked for. -> { open, needsOwnRequest, matches, deadlineLabel }
 */
export async function swapMatches(user, { swapTermState, availableSwapsFor }) {
  const { term, open } = await swapTermState();
  const deadlineLabel = deadlineView(term, 'swap').label;
  if (!open) return { open, needsOwnRequest: false, matches: [], deadlineLabel };
  const found = await availableSwapsFor(user, term);
  const matches = (found.items ?? []).map((i) => {
    const week = groupShape({ studyGroup: i.fromGroup.studyGroup, groupNumber: i.fromGroup.groupNumber }, sessionsOfEntries(i.schedule));
    return { group: i.fromGroup.studyGroup, theirDesiredGroups: (i.desiredGroups ?? []).map((g) => g.studyGroup), week: shapeLine(week), daysOff: week.daysOff, firstSlot: week.firstSlot, lastSlot: week.lastSlot };
  });
  return { open, needsOwnRequest: Boolean(found.needsOwnRequest), matches, deadlineLabel };
}

/**
 * The accept PROPOSAL (nothing changes): the OLDEST match from that group (the page's first), checked with the page's own
 * completeSwapChecks (read-only). -> { requestId, fromGroup, sentence, changes }. Throws the page's ApiErrors, or 409 /
 * 404 when there is no own Open request / no match from that group.
 */
export async function buildAcceptProposal(user, group, { swapTermState, availableSwapsFor, completeSwapChecks }) {
  const { term, open } = await swapTermState();
  if (!open) throw new ApiError(403, 'The swap deadline has passed, so swaps can no longer be completed');
  const found = await availableSwapsFor(user, term);
  if (found.needsOwnRequest) throw new ApiError(409, 'You can accept a swap only while you have your own Open swap request asking for their group. Send one first.');
  const match = (found.items ?? []).find((i) => labelKey(i.fromGroup.studyGroup) === labelKey(group));
  if (!match) throw new ApiError(404, `There is no matching swap request from ${group} right now`);
  await completeSwapChecks(user, String(match._id), term); // exactly what completing re-checks, without writing
  const current = await currentShape(user, term);
  const theirs = groupShape({ studyGroup: match.fromGroup.studyGroup, groupNumber: match.fromGroup.groupNumber }, sessionsOfEntries(match.schedule));
  const to = match.fromGroup.studyGroup;
  const from = current?.studyGroup ?? match.yourGroup?.studyGroup;
  const sentence = `This moves you to ${to} RIGHT AWAY: your whole weekly schedule changes to that group's. The other student moves to ${from}. Both requests become Completed. This can't be undone from the app.`;
  return {
    requestId: String(match._id),
    fromGroup: to,
    sentence,
    changes: [
      { label: 'Your group', before: from, after: to },
      { label: 'Your weekly schedule', before: current ? shapeLine(current) : from, after: shapeLine(theirs) },
      { label: 'The other student', before: to, after: from },
      { label: 'Both swap requests', before: 'Open', after: 'Completed' },
      { label: 'What happens', before: 'Nothing has changed yet', after: sentence },
    ],
  };
}
