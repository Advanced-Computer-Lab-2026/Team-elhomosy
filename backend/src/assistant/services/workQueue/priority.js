import { UNIVERSITY_TIMEZONE } from '../../../constants/enums.js';

/**
 * Hey Slotify work queues (Person B): how urgent one work item is, and the order of a queue.
 * Used by the Advisor, Coordinator and Administrator queues so all three follow the same rules.
 */

// The thresholds, in whole days (change them here only)
export const HIGH_WAITING_DAYS = 3;
export const NORMAL_WAITING_DAYS = 1;
export const HIGH_DEADLINE_DAYS = 3;
export const NORMAL_DEADLINE_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

/** A date's calendar day in Cairo, as a whole number of days (so "today" means today at the university). */
function cairoDay(date) {
  const ymd = new Intl.DateTimeFormat('en-CA', {
    timeZone: UNIVERSITY_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(date)); // e.g. "2026-12-08"
  return Date.parse(`${ymd}T00:00:00Z`) / DAY_MS;
}

/** Whole calendar days from one date to another, in Cairo time (today -> today = 0). */
export function daysBetween(from, to = new Date()) {
  return cairoDay(to) - cairoDay(from);
}

/**
 * How urgent an item is.
 *   waitingSince    when it started waiting on this user (or null)
 *   dueDate         a related deadline (or null)
 *   blocksSchedule  true when it stops a student's schedule from being processed
 * Returns { priority: 'high' | 'normal' | 'low', reason, waitingDays }
 */
export function priorityOf({ waitingSince = null, dueDate = null, blocksSchedule = false }, now = new Date()) {
  const waitingDays = waitingSince ? daysBetween(waitingSince, now) : null;
  const daysToDue = dueDate ? daysBetween(now, dueDate) : null; // 0 = the deadline is today (still open)
  const waitingText = waitingDays === 1 ? 'Waiting 1 day' : `Waiting ${waitingDays} days`;
  const result = (priority, reason) => ({ priority, reason, waitingDays });

  if (blocksSchedule) return result('high', "Blocks a student's schedule");
  if (daysToDue !== null && daysToDue < 0) return result('high', 'Deadline passed');
  if (daysToDue !== null && daysToDue <= HIGH_DEADLINE_DAYS) return result('high', daysToDue === 0 ? 'Deadline is today' : `Deadline in ${daysToDue} days`);
  if (waitingDays !== null && waitingDays >= HIGH_WAITING_DAYS) return result('high', waitingText);
  if (waitingDays !== null && waitingDays >= NORMAL_WAITING_DAYS) return result('normal', waitingText);
  if (daysToDue !== null && daysToDue <= NORMAL_DEADLINE_DAYS) return result('normal', `Deadline in ${daysToDue} days`);
  return result('low', 'New today');
}

const RANK = { high: 0, normal: 1, low: 2 };
const timeOf = (date) => (date ? new Date(date).getTime() : Infinity); // no date = last

/** Sorts a queue: high -> normal -> low; inside each, oldest waitingSince first, then the nearest dueDate. */
export function sortItems(items) {
  return [...items].sort(
    (a, b) =>
      RANK[a.priority] - RANK[b.priority] ||
      timeOf(a.waitingSince) - timeOf(b.waitingSince) ||
      timeOf(a.dueDate) - timeOf(b.dueDate) ||
      0
  );
}
