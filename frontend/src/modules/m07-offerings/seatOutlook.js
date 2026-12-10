/**
 * MODULE 7, Demand Forecast: small helpers shared by the Seat Gauge, the Seat outlook card, the list tag, "Add groups"
 * and the Admin Home. The numbers come from the backend (services/demandForecast.js); this file only words them and
 * recomputes a status for the live preview in "Add groups" (same rule as the backend's seatStatus).
 */

export const TYPE_LABEL = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };
export const TYPE_PLURAL = { lecture: 'lectures', tutorial: 'tutorials', lab: 'labs' };

/** Three states, three plain words, used the same way on every screen. */
export const STATUS_LABEL = { enough: 'Enough', tight: 'Tight', short: 'Short', nogroups: 'No groups yet' };
export const STATUS_TONE = { enough: 'success', tight: 'warning', short: 'danger', nogroups: 'neutral' };

export const CONFIDENCE_TEXT = {
  high: 'Most of this demand is certain (high confidence)',
  medium: 'About half of this demand is certain (medium confidence)',
  low: 'Most of this demand is a guess (low confidence)',
  none: 'Nobody is expected to need this course yet',
};

export const plural = (n, word, many) => `${n} ${n === 1 ? word : many ?? `${word}s`}`;

/** The same rule as the backend: short above the seats, tight from 85% (or when the high estimate is over), else enough. */
export function statusFor({ expected, high, seats }, tightRatio = 0.85) {
  if (seats <= 0) return expected > 0 ? 'short' : 'enough';
  if (expected > seats) return 'short';
  if (expected >= tightRatio * seats || high > seats) return 'tight';
  return 'enough';
}

/**
 * The outlook as it would be after adding more seats (the live preview in "Add groups"): `extra` = { tutorial: 25, lab: 0 }.
 * Returns { status, binding, shortBy, types } in the shape of the real outlook, so the same components can draw it.
 */
export function previewOutlook(outlook, extra = {}) {
  if (!outlook?.types) return outlook;
  const types = {};
  let binding = null;
  for (const [type, t] of Object.entries(outlook.types)) {
    const seats = t.seats + (extra[type] ?? 0);
    const expected = t.expected ?? outlook.expected; // in the live term each type has its own number
    const high = t.high ?? outlook.high;
    const ratio = seats > 0 ? expected / seats : expected > 0 ? Infinity : 0;
    types[type] = { ...t, seats, ratio, status: statusFor({ expected, high, seats }, outlook.tightRatio), shortBy: Math.max(0, expected - seats) };
    if (!binding || ratio > types[binding].ratio) binding = type;
  }
  const b = binding ? types[binding] : null;
  return { ...outlook, types, binding, expected: b?.expected ?? outlook.expected, high: b?.high ?? outlook.high, status: b ? b.status : outlook.status, shortBy: b ? b.shortBy : 0 };
}

/** "Tutorials: 16 seats short (expected 41, seats 25)" — the line in "Before you publish". */
export function checklistText(outlook) {
  const t = outlook.types?.[outlook.binding];
  if (!t) return '';
  const name = TYPE_PLURAL[outlook.binding].replace(/^./, (c) => c.toUpperCase());
  return outlook.status === 'short'
    ? `${name}: ${plural(outlook.shortBy, 'seat')} short (expected ${outlook.expected}, seats ${t.seats})`
    : `${name}: seats are tight (expected ${outlook.expected} of ${t.seats})`;
}

/** The current term: those students are already in the course, so nothing is "expected". */
function liveText(outlook) {
  const n = outlook.expected;
  const who = `${plural(n, 'student')} ${n === 1 ? 'is' : 'are'} in this course this term`;
  const t = outlook.types?.[outlook.binding];
  if (!t) return `${who}.`;
  const name = TYPE_PLURAL[outlook.binding];
  if (outlook.status === 'short') return `${who}, but the ${name} have only ${t.seats} seats.`;
  if (outlook.status === 'tight') return `${who}, and the ${name} have ${t.seats} seats: close to full.`;
  return `${who}. The seats are enough.`;
}

/** The sentence under the card title. */
export function summaryText(outlook) {
  if (outlook.live) return liveText(outlook);
  const range = outlook.low === outlook.high ? '' : ` (between ${outlook.low} and ${outlook.high})`;
  const t = outlook.types?.[outlook.binding];
  if (!t) return `About ${plural(outlook.expected, 'student')} will need this course${range}.`;
  const name = TYPE_PLURAL[outlook.binding];
  if (outlook.status === 'short') return `About ${plural(outlook.expected, 'student')} will need this course${range}, but the ${name} have only ${t.seats} seats: ${plural(outlook.shortBy, 'seat')} short.`;
  if (outlook.status === 'tight') return `About ${plural(outlook.expected, 'student')} will need this course${range}, and the ${name} have ${t.seats} seats: close to full.`;
  return `About ${plural(outlook.expected, 'student')} will need this course${range}. The seats are enough.`;
}
