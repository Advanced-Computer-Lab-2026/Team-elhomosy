/**
 * Module 11, slice 2: how a meeting's date and time read (Cairo time), e.g. "Thu 10 Dec, 10:00 – 10:20".
 * Days are "YYYY-MM-DD" (handled as calendar days); instants come from the API (ISO strings).
 */
const TZ = 'Africa/Cairo';

export const TOPICS = [
  { value: 'my_schedule', label: 'My schedule' },
  { value: 'extra_hours', label: 'Extra hours' },
  { value: 'graduation_plan', label: 'Graduation plan' },
  { value: 'other', label: 'Other' },
];
export const topicLabel = (value) => TOPICS.find((t) => t.value === value)?.label ?? value;

const at = (iso) => new Date(`${iso}T00:00:00Z`);
const utc = (iso, options) => at(iso).toLocaleDateString('en-GB', { timeZone: 'UTC', ...options });

/** "10:40" */
export const timeOf = (instant) => new Date(instant).toLocaleTimeString('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
/** "10:00 – 10:20" */
export const timeRange = (start, end) => `${timeOf(start)} – ${timeOf(end)}`;
/** "Thu 10 Dec" */
export const dayLabel = (iso) => `${utc(iso, { weekday: 'short' })} ${at(iso).getUTCDate()} ${utc(iso, { month: 'short' })}`;
/** "Thu 10 December" (screen readers) */
export const dayLabelLong = (iso) => `${utc(iso, { weekday: 'short' })} ${at(iso).getUTCDate()} ${utc(iso, { month: 'long' })}`;
/** "15 Dec" */
export const dayMonthOf = (iso) => utc(iso, { day: 'numeric', month: 'short' });
/** "10 Dec 2026" */
export const dayWithYear = (iso) => utc(iso, { day: 'numeric', month: 'short', year: 'numeric' });
/** { weekday: "SUN", day: 13, month: "Dec" } for the date tile */
export const tileParts = (iso) => ({ weekday: utc(iso, { weekday: 'short' }).toUpperCase(), day: at(iso).getUTCDate(), month: utc(iso, { month: 'short' }) });
/** The Cairo day of an instant: "2026-12-13" */
export const cairoDay = (instant) => new Date(instant).toLocaleDateString('en-CA', { timeZone: TZ });
/** "Sun 13 Dec, 08:40" */
export const instantLabel = (instant) => `${dayLabel(cairoDay(instant))}, ${timeOf(instant)}`;

/** Whole days from `today` to `iso` (both "YYYY-MM-DD"). */
export const daysBetween = (today, iso) => Math.round((at(iso) - at(today)) / 86400000);

/** "Today" · "Tomorrow" · "In 6 days" */
export function relativeDay(today, iso) {
  const n = daysBetween(today, iso);
  if (n <= 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  return `In ${n} days`;
}

/** "December 2026" from "2026-12" */
export const monthTitle = (month) => utc(`${month}-01`, { month: 'long', year: 'numeric' });
/** "2026-12" + n months */
export function addMonths(month, n) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** The month as weeks starting on SATURDAY: an array of "YYYY-MM-DD" or null (blank cells), 7 per week. */
export function monthWeeks(month) {
  const first = at(`${month}-01`);
  const lead = (first.getUTCDay() + 1) % 7; // Saturday = 0
  const daysIn = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const cells = [...Array(lead).fill(null), ...Array.from({ length: daysIn }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
}
export const WEEKDAY_HEADERS = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
