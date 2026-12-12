/**
 * MODULE 7, Demand Forecast: small helpers shared by the Seat Gauge, the Seat outlook card, the list tag, "Add groups"
 * and the Admin Home. The numbers come from the backend (services/demandForecast.js); this file only words them and
 * recomputes a status for the live preview in "Add groups" (same rule as the backend's seatStatus).
 */

export const TYPE_LABEL = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };
export const TYPE_PLURAL = { lecture: 'lectures', tutorial: 'tutorials', lab: 'labs' };

/** Three states, in plain words, used the same way on every screen. */
export const STATUS_LABEL = { enough: 'Enough seats', tight: 'Nearly full', short: 'Needs seats', nogroups: 'No groups yet' };
export const STATUS_TONE = { enough: 'success', tight: 'warning', short: 'danger', nogroups: 'neutral' };

/** How sure the estimate is, in a few words (the share of students who are certain). */
export const CONFIDENCE_TEXT = {
  high: 'Mostly certain',
  medium: 'Partly certain',
  low: 'Mostly a guess',
  none: 'Nobody expected yet',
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

/** The current term: those students are already in the course, so nothing is "expected". */
function liveText(outlook) {
  const n = outlook.expected;
  const who = `${plural(n, 'student')} ${n === 1 ? 'is' : 'are'} in this course this term`;
  const t = outlook.types?.[outlook.binding];
  if (!t) return `${who}.`;
  const name = TYPE_PLURAL[outlook.binding];
  if (outlook.status === 'short') return `${who}, but the ${name} have only ${t.seats} seats.`;
  if (outlook.status === 'tight') return `${who}, and the ${name} have ${t.seats} seats: nearly full.`;
  return `${who}. The seats are enough.`;
}

/** The sentence under the card title. */
export function summaryText(outlook) {
  if (outlook.live) return liveText(outlook);
  const range = outlook.low === outlook.high ? '' : ` (${outlook.low} to ${outlook.high})`;
  const t = outlook.types?.[outlook.binding];
  const who = `About ${plural(outlook.expected, 'student')} will need this course${range}`;
  if (!t) return `${who}.`;
  const name = TYPE_PLURAL[outlook.binding];
  // the numbers (seats, students) are on the gauge right under this sentence, so the card only says what it means
  if (outlook.status === 'short') return `The ${name} need ${plural(outlook.shortBy, 'more seat')}.`;
  if (outlook.status === 'tight') return `The ${name} are nearly full.`;
  return `${who}. The seats are enough.`;
}

/**
 * How one row of "Who is counted" counts, in plain words. `each` is the share of one student the row counts for
 * (1 = in full). Used by the "Why this number?" pop-up.
 */
export const KIND_INFO = {
  enrolled: { title: 'Registered this term', tone: 'sure', how: () => 'Already in the course.' },
  failed: { title: 'Must retake', tone: 'sure', how: () => 'Failed it before, so they need it again.' },
  plan: { title: 'In a graduation plan', tone: 'sure', how: () => 'A submitted or accepted plan puts it in this term.' },
  cohort_normal: { title: 'Normal students', tone: 'sure', how: () => 'Fixed schedule, so they all take it.' },
  cohort_advising: {
    title: 'Advising students',
    tone: 'maybe',
    how: (each, row) => {
      const b = row?.basis;
      const lowered = b && each < b.rate - 0.02 ? ' (lowered because a prerequisite is still in progress)' : '';
      return b?.source === 'history'
        ? `In past terms advising students took ${percent(b.rate)} of the courses recommended to them (measured on ${b.n} students), so each counts ${each}${lowered}.`
        : `The advisor chooses their courses, so each counts ${each}${each < 0.89 ? ' (0.9, lowered because a prerequisite is still in progress)' : ''}.`;
    },
  },
  retake: { title: 'May need to retake', tone: 'maybe', how: (each) => `Taking it now. Counts only if they fail: ${each} each.` },
  elective: {
    title: 'May choose it',
    tone: 'guess',
    how: (each, row) => {
      const b = row?.basis;
      if (b?.source === 'history') return `In past terms ${percent(b.rate)} of the students who could take this elective chose it (measured on ${b.n} students), so each counts ${each}.`;
      if (b?.source === 'pooled') return `Too few past students to measure this one. A typical elective is chosen by about ${percent(b.rate)} of those who could take it, so each counts ${each}.`;
      return `Electives are a choice: each counts ${each}.`;
    },
  },
};

/** "CS · semester 6" out of the backend's label (it adds a bracket or a colon after it); '' for rows without a group. */
export const groupOf = (row) => (/semester/.test(row.label) ? row.label.split(/\s*[(:]/)[0].trim() : '');

/** 0.86 becomes "86%". */
const percent = (n) => `${Math.round(n * 100)}%`;

/** A share like 0.9 or 0.77, without trailing zeros. */
export const shareText = (n) => String(Math.round(n * 100) / 100);
