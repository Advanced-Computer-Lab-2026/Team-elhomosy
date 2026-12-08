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

/** Pure: the confirm-card rows. */
export function swapChanges(current, desired, deadlineLabel) {
  const shapeLine = (g) => `${g.studyGroup}: ${g.daysOff.length ? `${g.daysOff.join(', ')} off` : 'no day off'}, slots ${g.firstSlot ?? '-'}–${g.lastSlot ?? '-'}`;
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

