/**
 * Module 11 date helpers. Days are "YYYY-MM-DD" strings (a Cairo calendar day, as the API sends them) and are
 * handled as plain calendar days (UTC maths), so the browser's own timezone never shifts them.
 */

const at = (iso) => new Date(`${iso}T00:00:00Z`);
const fmt = (iso, options) => at(iso).toLocaleDateString('en-GB', { timeZone: 'UTC', ...options });

export const addDays = (iso, n) => new Date(at(iso).getTime() + n * 86400000).toISOString().slice(0, 10);

/** "Tue 8" */
export const shortDay = (iso) => `${fmt(iso, { weekday: 'short' })} ${at(iso).getUTCDate()}`;
/** "Dec" */
export const monthOf = (iso) => fmt(iso, { month: 'short' });
/** "15 Dec" */
export const dayMonth = (iso) => fmt(iso, { day: 'numeric', month: 'short' });
/** "Tue 8 Dec, " for a confirmation */
export const longDay = (iso) => `${shortDay(iso)} ${monthOf(iso)}`;

/** "Sat 5 – Thu 10 Dec", or "Sat 28 Nov – Thu 3 Dec" across two months */
export function weekLabel(start, end) {
  const sameMonth = monthOf(start) === monthOf(end);
  return `${shortDay(start)}${sameMonth ? '' : ` ${monthOf(start)}`} – ${shortDay(end)} ${monthOf(end)}`;
}

/** ["2026-12-08", "2026-12-13", "2026-12-14"] -> "Tue 8, Sun 13 and Mon 14 Dec" (months named when they change). */
export function dayList(days) {
  const parts = days.map((d, i) => {
    const next = days[i + 1];
    return !next || monthOf(next) !== monthOf(d) ? `${shortDay(d)} ${monthOf(d)}` : shortDay(d);
  });
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
}

/** The GUC week rows, Saturday to Thursday, as JavaScript weekday numbers (0 Sunday ... 6 Saturday). */
export const WEEK_DAYS = [
  { value: 6, short: 'Sat' },
  { value: 0, short: 'Sun' },
  { value: 1, short: 'Mon' },
  { value: 2, short: 'Tue' },
  { value: 3, short: 'Wed' },
  { value: 4, short: 'Thu' },
];

/** "4 times" / "1 time" */
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

const longMonth = (iso) => at(iso).toLocaleDateString('en-GB', { timeZone: 'UTC', month: 'long' });
const yearOf = (iso) => iso.slice(0, 4);
/** The week calendar's title: "5 – 10 December 2026", "28 November – 3 December 2026", "27 December 2026 – 1 January 2027" */
export function weekTitle(start, end) {
  const d = (iso) => at(iso).getUTCDate();
  if (yearOf(start) !== yearOf(end)) return `${d(start)} ${longMonth(start)} ${yearOf(start)} – ${d(end)} ${longMonth(end)} ${yearOf(end)}`;
  if (longMonth(start) !== longMonth(end)) return `${d(start)} ${longMonth(start)} – ${d(end)} ${longMonth(end)} ${yearOf(end)}`;
  return `${d(start)} – ${d(end)} ${longMonth(end)} ${yearOf(end)}`;
}
/** "SAT" and 5 for a column header */
export const weekdayShort = (iso) => at(iso).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short' }).toUpperCase();
export const dayNumber = (iso) => at(iso).getUTCDate();
