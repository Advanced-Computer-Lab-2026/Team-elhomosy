/**
 * SHARED: GUC grades and GPA (lower is better: 0.7 best, 5.0 worst; probation = GPA >= 3.70).
 *
 *   import { GRADE_POINTS, computeGpa } from '../utils/grades.js';
 *   const { gpa, hours } = computeGpa(academicRecords);   // AcademicRecord rows (lean), any order
 *
 * Retake rule: when a course is taken again (the whole course, or a First / Second Makeup), ONLY the newest attempt
 * counts; older attempts drop out of the GPA and their hours are not counted twice. In-progress rows never count.
 * An unattended attempt counts as 5.0 whatever grade is stored (same as Module 10's transcript).
 *
 * "Newest" follows Module 10's transcript order inside an academic year:
 *   Winter -> Winter makeup -> Spring -> Summer -> Spring makeup
 * A First Makeup belongs to the failed regular attempt of the same academic year, a Second Makeup to the year before
 * (it is stored in the year after); a makeup of a Winter attempt is a "Winter makeup", any other one a "Spring makeup".
 * Equal positions: the later createdAt wins.
 *
 * Future cleanup (not done here): Module 10's controller and the seeds keep private copies of GRADE_POINTS and of this
 * ordering; they can import this file instead.
 */

export const GRADE_POINTS = Object.freeze({
  'A+': 0.7,
  A: 1.0,
  'A-': 1.3,
  'B+': 1.7,
  B: 2.0,
  'B-': 2.3,
  'C+': 2.7,
  C: 3.0,
  'C-': 3.3,
  'D+': 3.7,
  D: 4.0,
  F: 5.0,
  FA: 5.0,
});

/** Best -> worst. */
export const LETTERS = Object.freeze(['A+', 'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'F', 'FA']);
/** The passing letters, best -> worst (D is the worst pass). */
export const PASSING_LETTERS = Object.freeze(LETTERS.slice(0, LETTERS.indexOf('D') + 1));

export const UNATTENDED_POINTS = 5.0;
export const PROBATION_GPA = 3.7;
/** The GPA to aim for to be off probation (probation is 3.70 or higher). */
export const PROBATION_GPA_TARGET = 3.69;

/** Points of a letter, or null for an unknown one. */
export const pointsOf = (letter) => (Object.hasOwn(GRADE_POINTS, letter) ? GRADE_POINTS[letter] : null);

/** The WORST passing letter whose points are <= the given value (null when even A+ is above it). */
export function letterAtOrBetter(points) {
  for (let i = PASSING_LETTERS.length - 1; i >= 0; i -= 1) {
    if (GRADE_POINTS[PASSING_LETTERS[i]] <= points + 1e-9) return PASSING_LETTERS[i];
  }
  return null;
}

/** Points of one finished attempt: unattended = 5.0, otherwise its letter (null = not counted). */
export const attemptPoints = (a) => (a.status === 'unattended' ? UNATTENDED_POINTS : pointsOf(a.grade));

// ---------------------------------------------------------------- time order (Module 10's transcript sections)

const SECTION_INDEX = { winter: 0, winter_makeup: 1, spring: 2, summer: 3, spring_makeup: 4 };
const REGULAR = { Winter: 'winter', Spring: 'spring', Summer: 'summer' };
const MAKEUP = { 'First Makeup': 'first', 'Second Makeup': 'second' };
const startYear = (academicYear) => Number(String(academicYear).slice(0, 4));
const previousYear = (academicYear) => {
  const y = startYear(academicYear);
  return `${y - 1}/${y}`;
};
const isFinalFail = (a) => a.status === 'failed' || a.status === 'unattended';

/** A sortable position in time for every attempt (same rules as Module 10's placeAttempts). */
function positionOf(a, all) {
  let section = REGULAR[a.season];
  const makeup = MAKEUP[a.season];
  if (makeup) {
    const originYear = makeup === 'first' ? a.academicYear : previousYear(a.academicYear);
    const origin = all
      .filter((o) => REGULAR[o.season] && o.courseCode === a.courseCode && o.academicYear === originYear && isFinalFail(o))
      .sort((x, y) => SECTION_INDEX[REGULAR[y.season]] - SECTION_INDEX[REGULAR[x.season]])[0];
    section = !origin || origin.season === 'Winter' ? 'winter_makeup' : 'spring_makeup';
  }
  return startYear(a.academicYear) * 10 + (SECTION_INDEX[section] ?? 0);
}

const courseKey = (a) => String(a.courseCode ?? a.course?._id ?? a.course);
const createdMs = (a) => (a.createdAt ? new Date(a.createdAt).getTime() : 0);

/**
 * One row per course: its NEWEST finished attempt (in-progress rows and rows with no countable grade are ignored).
 * Each returned row gets `position` (its place in time) and `points`.
 */
export function newestAttempts(attempts = []) {
  const finished = attempts.filter((a) => a.status !== 'in_progress' && attemptPoints(a) !== null);
  const newest = new Map();
  for (const a of finished) {
    const row = { ...a, position: positionOf(a, finished), points: attemptPoints(a) };
    const key = courseKey(a);
    const cur = newest.get(key);
    if (!cur || row.position > cur.position || (row.position === cur.position && createdMs(row) > createdMs(cur))) newest.set(key, row);
  }
  return [...newest.values()];
}

/** GPA with the retake rule: { gpa (2 decimals, null without graded hours), hours, points }. */
export function computeGpa(attempts = []) {
  const rows = newestAttempts(attempts);
  const hours = rows.reduce((n, r) => n + (r.creditHours ?? 0), 0);
  const points = rows.reduce((n, r) => n + r.points * (r.creditHours ?? 0), 0);
  return { gpa: hours ? Math.round((points / hours) * 100) / 100 : null, hours, points };
}

/** The credit hours that count in the GPA (each course once, by its newest attempt). */
export const gradedHours = (attempts = []) => computeGpa(attempts).hours;
