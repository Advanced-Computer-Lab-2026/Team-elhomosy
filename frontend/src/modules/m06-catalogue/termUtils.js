// Helpers for the Academic Terms page. Dates are formatted in UTC so a date
// saved as "2026-09-19" is never shown as the 18th or 20th.

const fmt = (date, options) => new Date(date).toLocaleDateString('en-GB', { timeZone: 'Africa/Cairo', ...options });
// three-letter months everywhere ("Sep", never the browser's "Sept")
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const mon = (date) => MONTHS[new Date(date).getUTCMonth()];

/** "19 Sep" */
export const formatDay = (date) => `${new Date(date).getUTCDate()} ${mon(date)}`;

/** "19 Sep 2026" */
export const formatFull = (date) => `${formatDay(date)} ${new Date(date).getUTCFullYear()}`;

/** ISO string from the API -> "2026-09-19" for <input type="date"> */
export const toInputDate = (iso) => (iso ? String(iso).slice(0, 10) : '');

/** Current / Upcoming / Closed, as shown on the term cards. */
export function termStatus(term, now = new Date()) {
  if (term.isCurrent) return { label: 'Current', tone: 'success' };
  if (new Date(term.termEnd) < now) return { label: 'Closed', tone: 'neutral' };
  return { label: 'Upcoming', tone: 'info' };
}

   /** True once the whole day of a deadline is over (same rule as the backend, UTC). */
   export const isDeadlinePassed = (date, now = new Date()) =>
     Boolean(date) && now.getTime() >= new Date(date).getTime() + 24 * 60 * 60 * 1000;

// Must match SEASONS in backend/src/constants/enums.js
export const SEASON_OPTIONS = ['Winter', 'Spring', 'Summer'];

/** Academic years around today, e.g. "2025/2026" ... "2029/2030". */
export function yearOptions(extraYear) {
  const thisYear = new Date().getFullYear();
  const years = new Set();
  for (let y = thisYear - 1; y <= thisYear + 3; y += 1) years.add(`${y}/${y + 1}`);
  if (extraYear) years.add(extraYear);
  return [...years].sort().map((value) => ({ value, label: value.replace('/', ' / ') }));
}

export const emptyForm = {
  academicYear: '',
  season: '',
  termStart: '',
  termEnd: '',
  teachingStart: '',
  teachingEnd: '',
  advisingDeadline: '',
  swapDeadline: '',
  isCurrent: false,
};

/** Term document -> form values */
export function formFromTerm(term) {
  return {
    academicYear: term.academicYear,
    season: term.season,
    termStart: toInputDate(term.termStart),
    termEnd: toInputDate(term.termEnd),
    teachingStart: toInputDate(term.teachingStart),
    teachingEnd: toInputDate(term.teachingEnd),
    advisingDeadline: toInputDate(term.advisingDeadline),
    swapDeadline: toInputDate(term.swapDeadline),
    isCurrent: Boolean(term.isCurrent),
  };
}

// ------------------------------------------------------------------ periods and deadlines (Academic Terms card)

const DAY = 24 * 60 * 60 * 1000;
const WEEK = 7 * DAY;

/** "Sep" / "19" for a date tile */
export const monthShort = (date) => mon(date);
export const dayNumber = (date) => fmt(date, { day: 'numeric' });

/**
 * Where today is in a period [start, end] (end day included):
 *   { state: 'future', weeks, startsIn }  |  { state: 'running', weeks, week, progress }  |  { state: 'finished', weeks }
 */
export function periodProgress(start, end, now = new Date()) {
  const s = new Date(start).getTime();
  const e = new Date(end).getTime() + DAY; // the whole last day counts
  const weeks = Math.max(1, Math.ceil((e - s) / WEEK));
  const t = now.getTime();
  if (t < s) return { state: 'future', weeks, startsIn: Math.max(1, Math.ceil((s - t) / DAY)) };
  if (t >= e) return { state: 'finished', weeks };
  const week = Math.min(weeks, Math.floor((t - s) / WEEK) + 1);
  return { state: 'running', weeks, week, progress: week / weeks };
}

/** A deadline relative to today: "in N days" / "today" / "passed", and whether it is 30 days away or less. */
export function deadlineWhen(date, now = new Date()) {
  const left = Math.ceil((new Date(date).getTime() + DAY - now.getTime()) / DAY); // 1 on the day itself
  if (left <= 0) return { text: 'passed', soon: false };
  if (left === 1) return { text: 'today', soon: true };
  const n = left - 1;
  return { text: `in ${n} day${n === 1 ? '' : 's'}`, soon: n <= 30 };
}
