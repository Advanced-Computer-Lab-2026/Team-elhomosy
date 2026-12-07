import { User } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { UNIVERSITY_TIMEZONE, TIME_REGEX } from '../constants/enums.js';
import { findCurrentTerm, isDeadlinePassed } from './termDeadlines.js';

/**
 * Module 11 (Advising appointments): the ONE place for the meeting rules, so every endpoint applies them the same way.
 *
 *   - A meeting is 20 minutes (MEETING_MINUTES).
 *   - Office hours exist only inside the current term, up to the end of the advising-deadline day
 *     (same as termDeadlines.js: a deadline of 15 Dec stays open for the whole of 15 Dec).
 *   - A meeting can be cancelled until 2 hours before it starts (CANCEL_CUTOFF_HOURS).
 *
 * Times are entered and shown in the university's timezone (Africa/Cairo); the database stores real instants (UTC).
 * Dates in requests and answers are "YYYY-MM-DD" (a Cairo calendar day) and times are "HH:mm".
 */

export const MEETING_MINUTES = 20;
export const CANCEL_CUTOFF_HOURS = 2;
export const MAX_SLOTS_PER_REQUEST = 400; // a whole term of daily office hours still fits; stops accidental floods
const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;

// Weekdays as numbers, like JavaScript's getDay(): 0 Sunday ... 6 Saturday. Friday (5) is the GUC day off.
export const FRIDAY = 5;
export const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

// ---------------------------------------------------------------- Cairo calendar helpers

const partsFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: UNIVERSITY_TIMEZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});
const partsOf = (date) => Object.fromEntries(partsFormat.formatToParts(date).map((p) => [p.type, p.value]));

/** How far Cairo's wall clock is ahead of UTC at this instant (ms; changes with daylight saving). */
function cairoOffset(date) {
  const p = partsOf(date);
  const wall = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second);
  return wall - Math.floor(date.getTime() / 1000) * 1000;
}

/** "2026-12-08" + "10:20" (Cairo wall clock) -> the real instant. */
export function cairoInstant(dayIso, time = '00:00') {
  const [y, m, d] = dayIso.split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  const wall = Date.UTC(y, m - 1, d, h, mi);
  let t = wall - cairoOffset(new Date(wall));
  t = wall - cairoOffset(new Date(t)); // second pass: right on daylight-saving change days
  return new Date(t);
}

/** The Cairo calendar day of an instant: "2026-12-08". */
export const cairoDay = (date) => {
  const p = partsOf(new Date(date));
  return `${p.year}-${p.month}-${p.day}`;
};

/** The Cairo wall-clock time of an instant: "10:20". */
export const cairoTime = (date) => {
  const p = partsOf(new Date(date));
  return `${String(+p.hour % 24).padStart(2, '0')}:${p.minute}`;
};

/** The UTC calendar day of a stored date-only field (term dates, deadlines are saved as UTC midnight). */
export const utcDay = (date) => new Date(date).toISOString().slice(0, 10);

export const addDays = (dayIso, n) => new Date(Date.parse(`${dayIso}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
export const weekdayOf = (dayIso) => new Date(`${dayIso}T00:00:00Z`).getUTCDay();
const minutesOf = (time) => {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
};
const timeOf = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/** "15 Dec 2026" */
export const dayText = (dayIso) =>
  new Date(`${dayIso}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });

/** The Saturday that starts the GUC week holding this day (the week runs Saturday to Thursday). */
export const weekStartOf = (dayIso) => addDays(dayIso, -((weekdayOf(dayIso) + 1) % 7));

// ---------------------------------------------------------------- term window

/**
 * The current term and the days office hours may fall on, from today (Cairo) to the advising-deadline day,
 * both inside the term. Throws 409 without a current term, 403 once advising has closed.
 * Returns { term, firstDay, lastDay, deadlineDay }.
 */
export async function officeHoursWindow(now = new Date()) {
  const term = await findCurrentTerm();
  if (!term) throw new ApiError(409, 'No current term is set. Ask an administrator to create one.');
  const deadlineDay = utcDay(term.advisingDeadline);
  if (isDeadlinePassed(term, 'advising', now)) {
    throw new ApiError(403, `Advising closed on ${dayText(deadlineDay)}, so office hours can no longer be added.`);
  }
  const today = cairoDay(now);
  const termFirst = utcDay(term.termStart);
  const termLast = utcDay(term.termEnd);
  const firstDay = today > termFirst ? today : termFirst;
  const lastDay = deadlineDay < termLast ? deadlineDay : termLast;
  if (firstDay > lastDay) throw new ApiError(403, `Advising closed on ${dayText(deadlineDay)}, so office hours can no longer be added.`);
  return { term, firstDay, lastDay, deadlineDay };
}

// ---------------------------------------------------------------- building office hours

/**
 * Checks an "Add office hours" request and turns it into 20-minute times (not saved, not checked for overlaps).
 * body: { days: [0-6 without 5], from: "10:00", to: "12:00", minutes: 20, startDate: "YYYY-MM-DD", until: "deadline" | "week" | "YYYY-MM-DD" }
 * window: from officeHoursWindow(). Times that already started are left out.
 * Returns { times: [{ start, end }], startDay, endDay }.
 */
export function buildOfficeHourTimes(body, { firstDay, lastDay, deadlineDay }, now = new Date()) {
  const days = [...new Set((Array.isArray(body.days) ? body.days : []).map(Number))];
  if (days.length === 0) throw new ApiError(400, 'Pick at least one day');
  if (days.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) throw new ApiError(400, 'Days are weekday numbers from 0 (Sunday) to 6 (Saturday)');
  if (days.includes(FRIDAY)) throw new ApiError(400, 'Friday is not a working day');

  const { from, to } = body;
  if (!TIME_REGEX.test(from ?? '') || !TIME_REGEX.test(to ?? '')) throw new ApiError(400, 'Enter From and To as 24-hour times, e.g. 10:00');
  const fromMin = minutesOf(from);
  const toMin = minutesOf(to);
  if (toMin <= fromMin) throw new ApiError(400, 'The end time must be after the start time');

  const minutes = body.minutes === undefined ? MEETING_MINUTES : Number(body.minutes);
  if (minutes !== MEETING_MINUTES) throw new ApiError(400, `Meetings are ${MEETING_MINUTES} minutes long`);
  if (toMin - fromMin < minutes) throw new ApiError(400, `From and To must be at least ${minutes} minutes apart`);

  const startDay = body.startDate || firstDay;
  if (!ISO_DAY.test(startDay)) throw new ApiError(400, 'Enter the start date as YYYY-MM-DD');
  if (startDay < firstDay) throw new ApiError(400, `Office hours can start on ${dayText(firstDay)} at the earliest`);
  if (startDay > lastDay) throw new ApiError(400, `Advising closes on ${dayText(deadlineDay)}, so pick a start date on or before it`);

  const until = body.until || 'deadline';
  let endDay;
  if (until === 'deadline') endDay = lastDay;
  else if (until === 'week') endDay = addDays(startDay, 6) < lastDay ? addDays(startDay, 6) : lastDay;
  else if (ISO_DAY.test(until)) {
    if (until < startDay) throw new ApiError(400, 'The last day must be on or after the start date');
    if (until > lastDay) throw new ApiError(400, `Advising closes on ${dayText(deadlineDay)}, so office hours can't go past it`);
    endDay = until;
  } else throw new ApiError(400, 'Until must be "deadline", "week" or a date (YYYY-MM-DD)');

  const times = [];
  for (let day = startDay; day <= endDay; day = addDays(day, 1)) {
    if (!days.includes(weekdayOf(day))) continue;
    for (let m = fromMin; m + minutes <= toMin; m += minutes) {
      const start = cairoInstant(day, timeOf(m));
      if (start <= now) continue; // already started
      times.push({ start, end: new Date(start.getTime() + minutes * MINUTE_MS) });
    }
  }
  if (times.length > MAX_SLOTS_PER_REQUEST) {
    throw new ApiError(400, `That makes ${times.length} times. Add at most ${MAX_SLOTS_PER_REQUEST} at once: pick fewer days or a shorter period.`);
  }
  return { times, startDay, endDay };
}

/** True when the two time ranges share at least one minute. */
export const overlaps = (a, b) => a.start < b.end && b.start < a.end;

// ---------------------------------------------------------------- booking and cancelling (used by the next slices)

/** A student may book a time only while it is in the future and advising is still open. */
export function assertSlotBookable(slot, term, now = new Date()) {
  if (new Date(slot.start) <= now) throw new ApiError(409, 'This time has already passed. Pick another one.');
  if (isDeadlinePassed(term, 'advising', now)) {
    throw new ApiError(403, `Advising closed on ${dayText(utcDay(term.advisingDeadline))}, so meetings can no longer be booked.`);
  }
}

/** A meeting can be cancelled until 2 hours before it starts. */
export function assertCanCancel(slotStart, now = new Date()) {
  if (new Date(slotStart).getTime() - now.getTime() < CANCEL_CUTOFF_HOURS * 60 * MINUTE_MS) {
    throw new ApiError(409, `Meetings can be cancelled until ${CANCEL_CUTOFF_HOURS} hours before they start.`);
  }
}

// ---------------------------------------------------------------- slice 2: students booking with their advisor

/** "Sun 13 Dec" (Cairo day of an instant) */
export const slotDayText = (date) =>
  new Date(date).toLocaleDateString('en-GB', { timeZone: UNIVERSITY_TIMEZONE, weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');

/** "Sun 13 Dec, 10:40 – 11:00" */
export const slotText = (start, end) => `${slotDayText(start)}, ${cairoTime(start)} – ${cairoTime(end)}`;

/** The last moment a meeting can be cancelled (2 hours before it starts). */
export const cancelUntil = (slotStart) => new Date(new Date(slotStart).getTime() - CANCEL_CUTOFF_HOURS * 60 * MINUTE_MS);

/** True while advising is open for this slot's day: the slot starts on or before the advising-deadline day (Cairo). */
export const beforeAdvisingDeadline = (slotStart, term) => cairoDay(slotStart) <= utcDay(term.advisingDeadline);

/**
 * The advising student's advisor, or a reason they have none (no throw: the page still shows past meetings).
 * Returns { advisor, reason }. advisor: the User document (fullName, advisor.inAdvisingSystem) or null.
 */
export async function studentAdvisor(student) {
  const advisorId = student.student?.assignedAdvisor;
  if (!advisorId) return { advisor: null, reason: "You don't have an advisor yet. The coordinator assigns one, then you can book meetings." };
  const advisor = await User.findById(advisorId).select('fullName email isActive advisor').lean();
  if (!advisor || !advisor.isActive || !advisor.advisor?.inAdvisingSystem) {
    return { advisor: advisor ?? null, reason: 'Your advisor is no longer in the advising system. The coordinator will assign a new one.' };
  }
  return { advisor, reason: null };
}

/** The message shown while a student already holds a booked meeting. */
export const alreadyBookedText = (slotStart, now = new Date()) =>
  new Date(slotStart) > now
    ? `You already have a meeting on ${slotDayText(slotStart)} at ${cairoTime(slotStart)}, so booking is off. Cancel it first if you need another time.`
    : `Your meeting on ${slotDayText(slotStart)} at ${cairoTime(slotStart)} is still open until your advisor closes it, so booking is off for now.`;

/**
 * Every rule a booking must pass (POST /appointments). Throws 403/404/409 with a readable message.
 * ctx: { slot, term, advisorId, taken (bool: the slot already holds a meeting), existing (the student's booked meeting
 * with its slot populated, or null) }
 */
export function assertCanBook({ slot, term, advisorId, taken, existing }, now = new Date()) {
  if (!slot) throw new ApiError(404, 'This time no longer exists. Pick another one.');
  if (String(slot.advisor) !== String(advisorId)) throw new ApiError(403, "You can only book your own advisor's office hours");
  if (!term || String(slot.term) !== String(term._id)) throw new ApiError(409, 'This time is not in the current term. Pick another one.');
  if (existing) throw new ApiError(409, alreadyBookedText(existing.slot?.start ?? now, now));
  assertSlotBookable(slot, term, now);
  if (!beforeAdvisingDeadline(slot.start, term)) {
    throw new ApiError(403, `Advising closes on ${dayText(utcDay(term.advisingDeadline))}, so this time can't be booked.`);
  }
  if (taken) throw new ApiError(409, 'Someone just booked this time. Pick another one.');
}
