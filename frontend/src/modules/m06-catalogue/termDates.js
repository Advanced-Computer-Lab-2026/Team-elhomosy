// Academic Terms page: the term's dates as plain calendar days.
// Every date is read as "YYYY-MM-DD" and turned into the UTC midnight of that day (a number), so a deadline saved as
// 15 December is drawn on the 15th whatever the browser's time zone. "Today" is the viewer's own calendar day.

export const DAY = 24 * 60 * 60 * 1000;
export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const WEEKDAYS = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'];

/** "2026-12-15…" (or a Date) -> the UTC midnight of that calendar day, or null. */
export function dayOf(value) {
  if (!value) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(typeof value === 'string' ? value : '');
  if (m) return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

/** The viewer's today, as a calendar day. */
export function todayDay(now = new Date()) {
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
}

const parts = (t) => {
  const d = new Date(t);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate() };
};
/** Saturday 0 … Friday 6 (our weeks run Saturday to Friday) */
export const col = (t) => (new Date(t).getUTCDay() + 1) % 7;
export const dayNum = (t) => parts(t).d;
export const monthShort = (t) => MONTH_SHORT[parts(t).m];
/** "15 December" */
export const dayMonthLong = (t) => `${parts(t).d} ${MONTH_NAMES[parts(t).m]}`;
/** "15 December 2026" */
export const fullDate = (t) => `${dayMonthLong(t)} ${parts(t).y}`;
/** { y, m } of a day */
export const monthOf = (t) => ({ y: parts(t).y, m: parts(t).m });

/** "today" · "tomorrow" · "in 20 days" · "yesterday" · "12 days ago" */
export function whenText(t, today) {
  const n = Math.round((t - today) / DAY);
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n > 1) return `in ${n} days`;
  if (n === -1) return 'yesterday';
  return `${-n} days ago`;
}

// The dates a term really has (backend/src/models/Term.js). kind: 'deadline' (orange) or 'term' (teal).
export const TERM_DATES = [
  { field: 'termStart', kind: 'term', name: 'Term starts', short: 'Term starts' },
  { field: 'teachingStart', kind: 'term', name: 'Teaching starts', short: 'Classes start' },
  { field: 'advisingDeadline', kind: 'deadline', name: 'Advising deadline', short: 'Advising due' },
  { field: 'swapDeadline', kind: 'deadline', name: 'Swap deadline', short: 'Swap due' },
  { field: 'teachingEnd', kind: 'term', name: 'Teaching ends', short: 'Classes end' },
  { field: 'termEnd', kind: 'term', name: 'Term ends', short: 'Term ends' },
];

/**
 * Everything the calendar and the "Important dates" sidebar need from one term (a missing date is simply skipped):
 *   events    [{ field, kind, name, short, t }] by date (deadlines first on the same day)
 *   byDay     Map(day -> events)
 *   weekOf    (saturday) -> week number of that row (teaching start to term end), or null outside
 *   teachingWeeks, currentWeek (null outside the teaching period)
 *   upcoming / passed   the events from today on / before today
 */
export function termModel(term, today = todayDay()) {
  const events = TERM_DATES.map((d) => ({ ...d, t: dayOf(term[d.field]) }))
    .filter((e) => e.t != null)
    .sort((a, b) => a.t - b.t || (a.kind === 'deadline' ? -1 : 0) - (b.kind === 'deadline' ? -1 : 0));
  const byDay = new Map();
  events.forEach((e) => byDay.set(e.t, [...(byDay.get(e.t) ?? []), e]));

  const teachStart = dayOf(term.teachingStart);
  const teachEnd = dayOf(term.teachingEnd);
  const hasTeaching = teachStart != null && teachEnd != null && teachEnd >= teachStart;
  const firstSat = hasTeaching ? teachStart - col(teachStart) * DAY : null; // the Saturday of teaching week 1
  // the rows are numbered from the first teaching week to the end of the term (after teaching ends: the weeks up to "Term ends")
  const termEnd = dayOf(term.termEnd);
  const lastDay = hasTeaching ? Math.max(teachEnd, termEnd ?? teachEnd) : null;
  const numberOf = (sat) => Math.round((sat - firstSat) / (7 * DAY)) + 1;
  const weekOf = (sat) => (hasTeaching && sat + 6 * DAY >= teachStart && sat <= lastDay ? numberOf(sat) : null);
  const teachingWeeks = hasTeaching ? numberOf(teachEnd - col(teachEnd) * DAY) : null; // teaching only
  const currentWeek = hasTeaching && today >= teachStart && today <= teachEnd ? numberOf(today - col(today) * DAY) : null;

  return {
    events,
    byDay,
    weekOf,
    teachingWeeks,
    currentWeek,
    upcoming: events.filter((e) => e.t >= today),
    passed: events.filter((e) => e.t < today),
  };
}

/** The month the calendar opens on: this month for the current term, else the month teaching starts. */
export function initialMonth(term, today = todayDay()) {
  const start = dayOf(term?.teachingStart) ?? dayOf(term?.termStart);
  return monthOf(term?.isCurrent || start == null ? today : start);
}

/** The weeks (Saturday -> Friday) that show month { y, m }: [{ sat, days: [t × 7] }] */
export function monthWeeks({ y, m }) {
  const first = Date.UTC(y, m, 1);
  const last = Date.UTC(y, m + 1, 0);
  const weeks = [];
  for (let sat = first - col(first) * DAY; sat <= last; sat += 7 * DAY) {
    weeks.push({ sat, days: Array.from({ length: 7 }, (_, i) => sat + i * DAY) });
  }
  return weeks;
}

export const addMonths = ({ y, m }, n) => monthOf(Date.UTC(y, m + n, 1));
