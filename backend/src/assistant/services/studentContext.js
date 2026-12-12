import { locate, targetId } from '../tools/system/pages.js';
import { Notification, SchedulingPreference, SlotChangeRequest, StudentSchedule, SwapRequest, ExtraHoursRequest, SETTLEMENT_STATUSES, SLOT_CHANGE_STATUSES, SWAP_STATUSES } from '../../models/index.js';
import { DAYS, GUC_SLOTS } from '../../constants/enums.js';
import { findCurrentTerm, isDeadlinePassed } from '../../services/termDeadlines.js';
import { studentEntries } from '../../services/extraHoursEntries.js';

/**
 * "Hey Slotify" student context (Person A): what a student can see of their own week, their deadlines and the things
 * waiting for them. Read-only. Everything in Africa/Cairo time, read with Intl (Egypt has summer time: never a fixed offset).
 */

export const TZ = 'Africa/Cairo';
export const TEACHING_DAYS = DAYS; // Saturday ... Thursday (Friday off)
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// ---------------------------------------------------------------- Cairo time (pure)

const toMinutes = (hhmm) => {
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + m;
};

/** { day: 'Tuesday', minutes: 615, dateKey: '2026-12-08' } for a moment, in Africa/Cairo (DST handled by Intl). */
export function cairoNow(date = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'long', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(date)
      .map((p) => [p.type, p.value])
  );
  return { day: parts.weekday, minutes: Number(parts.hour) * 60 + Number(parts.minute), dateKey: `${parts.year}-${parts.month}-${parts.day}` };
}

/** 'today' | 'tomorrow' | a day name -> the day name (in Cairo). */
export function resolveDay(day, now = new Date()) {
  const today = cairoNow(now).day;
  if (!day || day === 'today') return today;
  if (day === 'tomorrow') return WEEK[(WEEK.indexOf(today) + 1) % 7];
  return day;
}

/** The GUC slot (1-5) a session starts in: the exact start time, else the slot whose time contains it. */
export function slotOf(startTime) {
  const exact = GUC_SLOTS.find((s) => s.start === startTime);
  if (exact) return exact.slot;
  const t = toMinutes(startTime);
  const inside = GUC_SLOTS.find((s) => t >= toMinutes(s.start) && t < toMinutes(s.end));
  return inside?.slot ?? null;
}

// ---------------------------------------------------------------- the visible schedule (req 31)

/**
 * Copy of the student visibility rule of getVisibleSchedule in controllers/m09-schedules.controller.js; keep in sync.
 * Normal: kind 'standard' AND status 'processed'. Advising: kind 'advising' AND status 'ready_for_review' or 'processed'.
 * Then studentEntries (services/extraHoursEntries.js) hides courses whose extra-hours request is not settled.
 * Returns { term, schedule (entries filtered), why (when nothing is visible) }.
 */
export async function visibleSchedule(user) {
  const term = await findCurrentTerm().lean();
  if (!term) return { term: null, schedule: null, why: 'No current term is set yet.' };
  const schedule = await StudentSchedule.findOne({ student: user._id, term: term._id })
    .populate({ path: 'entries.offering', populate: { path: 'course', select: 'code name' } })
    .lean();
  const type = user.student?.studentType;
  const visible =
    schedule &&
    ((type === 'normal' && schedule.kind === 'standard' && schedule.status === 'processed') ||
      (type === 'advising' && schedule.kind === 'advising' && ['ready_for_review', 'processed'].includes(schedule.status)));
  if (!visible) return { term, schedule: null, why: whyHidden(user, schedule) };
  const { entries } = await studentEntries(schedule);
  return { term, schedule: { ...schedule, entries }, why: null };
}

/** Why the student sees no schedule yet, from the workflow status the app derives (exact names). */
export function whyHidden(user, schedule) {
  const wf = user.student?.workflow ?? {};
  if (user.student?.studentType === 'normal') {
    if (!schedule) return 'You are not in a study group yet: the Coordinator assigns study groups.';
    return 'Your group schedule is not published yet.';
  }
  const step = wf.blockingStep ? ` (${wf.blockingStep})` : '';
  if (wf.status === 'Reopened') return `Your advisor reopened your schedule to update it${step}.`;
  return `Your advisor is still preparing your schedule: status ${wf.status ?? 'Not Started'}${step}.`;
}

// ---------------------------------------------------------------- the week (pure)

const FIELDS = { lecture: 'lectureGroup', tutorial: 'tutorialGroup', lab: 'labGroup' };

/** Every class of a schedule: [{ day, slot, startTime, endTime, type, code, name, room }], in week order. */
export function weekOf(schedule) {
  const out = [];
  for (const e of schedule?.entries ?? []) {
    const offering = e.offering;
    if (!offering?.groups) continue;
    for (const [type, field] of Object.entries(FIELDS)) {
      const group = offering.groups.find((g) => e[field] && String(g._id) === String(e[field]));
      for (const s of group?.sessions ?? []) {
        out.push({ day: s.day, slot: slotOf(s.startTime), startTime: s.startTime, endTime: s.endTime, type, group: group.groupNumber, code: offering.course?.code ?? '', name: offering.course?.name ?? '', room: s.room });
      }
    }
  }
  return out.sort((a, b) => TEACHING_DAYS.indexOf(a.day) - TEACHING_DAYS.indexOf(b.day) || a.startTime.localeCompare(b.startTime));
}

export const classesOn = (week, day) => week.filter((c) => c.day === day);

/** The GUC slots (1-5) of a day with no class: [{ slot, start, end }]. */
export function freeSlots(week, day) {
  const busy = new Set(classesOn(week, day).map((c) => c.slot));
  return GUC_SLOTS.filter((s) => !busy.has(s.slot)).map(({ slot, start, end }) => ({ slot, start, end }));
}

/**
 * The next class from a moment (Cairo time): later today, else the next teaching day, wrapping to next week.
 * -> { ...class, when: 'today' | 'tomorrow' | <day>, inDays } or null (no classes at all).
 */
export function nextClass(week, now = new Date()) {
  if (!week.length) return null;
  const c = cairoNow(now);
  for (let i = 0; i <= 7; i += 1) {
    const day = WEEK[(WEEK.indexOf(c.day) + i) % 7];
    const found = classesOn(week, day).find((x) => i > 0 || toMinutes(x.startTime) > c.minutes);
    if (found) return { ...found, when: i === 0 ? 'today' : i === 1 ? 'tomorrow' : day, inDays: i };
  }
  return null;
}

// ---------------------------------------------------------------- deadlines (pure)

const dayKey = (date, timeZone) => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
const dayNumber = (key) => Date.parse(`${key}T00:00:00Z`) / DAY_MS;

/**
 * One deadline of the term: { name, date, label, open, daysLeft } — the deadline is a calendar day (stored as that day in
 * UTC; open for the whole day, same rule as services/termDeadlines.js); daysLeft counts from TODAY IN CAIRO (0 = today).
 */
export function deadlineView(term, name, now = new Date()) {
  const field = name === 'swap' ? 'swapDeadline' : 'advisingDeadline';
  const date = term?.[field];
  if (!date) return { name, date: null, label: null, open: true, daysLeft: null };
  const deadlineDay = dayKey(new Date(date), 'UTC');
  const open = !isDeadlinePassed(term, name, now);
  const daysLeft = open ? Math.max(0, dayNumber(deadlineDay) - dayNumber(dayKey(now, TZ))) : 0;
  const label = new Date(date).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  return { name, date: deadlineDay, label, open, daysLeft };
}

/** The deadlines of the term that are open and at most `days` days away. */
export const upcomingDeadlines = (term, now = new Date(), days = 7) =>
  ['advising', 'swap'].map((n) => deadlineView(term, n, now)).filter((d) => d.date && d.open && d.daysLeft <= days);

// ---------------------------------------------------------------- what is waiting for the student

/**
 * The open items that need THIS student, each { key, label, detail, to } (links are real frontend routes).
 *   normal:   an Open swap request (+ the swap deadline)
 *   advising: pending slot-change requests, extra hours awaiting the payment choice (or failed), preferences not sent while
 *             the advising deadline is open, a schedule Ready for Student Review
 *   both:     unread notifications
 */
export async function openItems(user, term) {
  const items = [];
  const type = user.student?.studentType;
  const wf = user.student?.workflow ?? {};
  if (type === 'normal' && term) {
    const swap = await SwapRequest.findOne({ student: user._id, term: term._id, status: SWAP_STATUSES.OPEN }).select('desiredGroups currentGroup createdAt').lean();
    if (swap) {
      const d = deadlineView(term, 'swap');
      items.push({
        key: 'swap',
        label: 'Your swap request is Open',
        detail: `From ${swap.currentGroup?.studyGroup ?? 'your group'} to ${(swap.desiredGroups ?? []).map((g) => g.studyGroup).join(', ')}${d.date ? `; swaps close ${d.label}` : ''}`,
        ...at(user, 'swap_groups', 'swap.myrequest', {}, '/swap-groups'),
      });
    }
  }
  if (type === 'advising') {
    const [slotChanges, extra, prefs] = await Promise.all([
      term ? SlotChangeRequest.countDocuments({ student: user._id, term: term._id, status: SLOT_CHANGE_STATUSES.PENDING }) : 0,
      ExtraHoursRequest.find({ student: user._id, status: 'approved', settlementStatus: { $in: [SETTLEMENT_STATUSES.AWAITING_CHOICE, SETTLEMENT_STATUSES.FAILED] } }).select('reference amount settlementStatus').lean(),
      term ? SchedulingPreference.exists({ student: user._id, term: term._id }) : true,
    ]);
    if (wf.status === 'Ready for Student Review') items.push({ key: 'review', label: 'Your schedule is Ready for Student Review', detail: 'Check it, and ask for a slot change if something does not work', to: '/my-schedule' });
    for (const r of extra) {
      items.push({
        key: `extra-${r.reference}`,
        label: r.settlementStatus === SETTLEMENT_STATUSES.FAILED ? `${r.reference}: the payment failed` : `${r.reference}: choose how to pay`,
        detail: `Approved extra hours, EGP ${Number(r.amount).toLocaleString('en-US')}; the course appears after you pay or defer`,
        ...at(user, 'extra_hours', targetId('eh.request', r.reference), { awaiting: r.settlementStatus === SETTLEMENT_STATUSES.AWAITING_CHOICE }, '/my-extra-hours'),
      });
    }
    if (slotChanges) items.push({ key: 'slot-changes', label: `${slotChanges} slot change request${slotChanges === 1 ? '' : 's'} pending`, detail: 'Waiting for your advisor', ...at(user, 'weekly_schedule', 'week.pending', {}, '/schedule-changes') });
    const adv = deadlineView(term, 'advising');
    if (!prefs && adv.open) items.push({ key: 'preferences', label: 'Scheduling preferences not sent yet', detail: adv.date ? `Open until ${adv.label}` : 'Still open', ...at(user, 'preferences', 'pref.save', {}, '/preferences') });
  }
  const unread = await Notification.countDocuments({ user: user._id, isRead: false });
  if (unread) items.push({ key: 'notifications', label: `${unread} unread notification${unread === 1 ? '' : 's'}`, detail: '', to: '/notifications' });
  return { items, workflow: { status: wf.status ?? null, blockingStep: wf.blockingStep ?? null }, unread };
}

/** An open item's link: { to, highlight? } on the page that shows it (tools/system/pages.js), or { to: fallback }. */
function at(user, pageKey, id, facts, fallback) {
  const place = locate(user, pageKey, id, facts);
  return place ? { to: place.to, ...(place.highlight && { highlight: place.highlight }) } : { to: fallback };
}
