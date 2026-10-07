// Helpers for the Academic Terms page. Dates are formatted in UTC so a date
// saved as "2026-09-19" is never shown as the 18th or 20th.

const fmt = (date, options) => new Date(date).toLocaleDateString('en-GB', { timeZone: 'UTC', ...options });

/** "19 Sep" */
export const formatDay = (date) => fmt(date, { day: 'numeric', month: 'short' });

/** "19 Sep 2026" */
export const formatFull = (date) => fmt(date, { day: 'numeric', month: 'short', year: 'numeric' });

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
