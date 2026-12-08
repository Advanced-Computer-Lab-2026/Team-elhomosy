import { AcademicRecord, StudentSchedule } from '../../models/index.js';
import { findCurrentTerm } from '../../services/termDeadlines.js';
import { studentEntries } from '../../services/extraHoursEntries.js';
import { GRADE_POINTS, PASSING_LETTERS, computeGpa, newestAttempts, pointsOf } from '../../utils/grades.js';

/**
 * "Hey Slotify" GPA coach (Person A). Read-only: it never changes data.
 *
 * The GPA shown is ALWAYS the stored User.student.gpa (what Academic history / Profile show), for both student types.
 *   normal students    pastHours = User.student.completedHours; this term = their processed standard schedule
 *   advising students  pastHours = graded hours from AcademicRecord (retake rule, utils/grades.js); this term = their
 *                      processed advising schedule (only courses they can see), else their in-progress records.
 *                      A course retaken this term takes its old attempt out of the past first (not counted twice).
 * If an advising student's stored GPA differs from their records, ONE line is logged per user (no numbers).
 *
 * The maths (neededTermAverage, planGrades, resultingGpa, retakeRows) is pure, so it can be checked without a database.
 */

const round2 = (n) => (n === null || n === undefined ? null : Math.round(n * 100) / 100);
const EPS = 1e-9;
const loggedMismatch = new Set();

// ---------------------------------------------------------------- inputs

async function termCoursesFromSchedule(user, term, kind) {
  if (!term) return null;
  const schedule = await StudentSchedule.findOne({ student: user._id, term: term._id, kind, status: 'processed' })
    .populate('entries.course', 'code name creditHours')
    .lean();
  if (!schedule) return null;
  // an advising student sees only settled extra-hours courses (same rule as My schedule)
  const entries = kind === 'advising' ? (await studentEntries(schedule)).entries : schedule.entries;
  return entries.filter((e) => e.course?.code).map((e) => ({ code: e.course.code, name: e.course.name, creditHours: e.course.creditHours ?? 0 }));
}

/**
 * { currentGpa, pastHours, termCourses: [{ code, name, creditHours, retake?: { oldGrade, oldPoints, oldHours } }],
 *   source: 'records' | 'profile', termSource: 'schedule' | 'in_progress' | 'none', standing, termName }
 */
export async function inputsFor(user) {
  const s = user.student ?? {};
  const term = await findCurrentTerm().lean();
  const termName = term ? `${term.season} ${term.academicYear}` : null;
  const storedGpa = typeof s.gpa === 'number' ? s.gpa : null;
  const base = { currentGpa: storedGpa, standing: s.academicStanding ?? null, termName };

  if (s.studentType !== 'advising') {
    const termCourses = await termCoursesFromSchedule(user, term, 'standard');
    return { ...base, pastHours: s.completedHours ?? 0, termCourses: termCourses ?? [], source: 'profile', termSource: termCourses ? 'schedule' : 'none' };
  }

  const records = await AcademicRecord.find({ student: user._id }).populate('course', 'name').lean();
  const computed = computeGpa(records);
  if (storedGpa !== null && computed.gpa !== null && Math.abs(computed.gpa - storedGpa) > 0.005 && !loggedMismatch.has(String(user._id))) {
    loggedMismatch.add(String(user._id));
    console.info(`[assistant] gpa-coach user=${user._id} stored GPA differs from records`);
  }

  let termCourses = await termCoursesFromSchedule(user, term, 'advising');
  let termSource = 'schedule';
  if (!termCourses) {
    termCourses = records
      .filter((r) => r.status === 'in_progress')
      .map((r) => ({ code: r.courseCode, name: r.course?.name ?? r.courseCode, creditHours: r.creditHours ?? 0 }));
    termSource = termCourses.length ? 'in_progress' : 'none';
  }
  const newest = new Map(newestAttempts(records).map((r) => [r.courseCode, r]));
  termCourses = termCourses.map((c) => {
    const old = newest.get(c.code);
    return old ? { ...c, retake: { oldGrade: old.status === 'unattended' ? 'F' : old.grade, oldPoints: old.points, oldHours: old.creditHours ?? 0 } } : c;
  });

  return { ...base, currentGpa: storedGpa ?? computed.gpa, pastHours: computed.hours, termCourses, source: 'records', termSource };
}

// ---------------------------------------------------------------- the maths (pure)

/** The past without the old attempts of courses retaken this term: { gpa, hours, points }. */
export function baseOf(inputs) {
  const hours0 = inputs.currentGpa === null || inputs.currentGpa === undefined ? 0 : inputs.pastHours ?? 0;
  let points = (inputs.currentGpa ?? 0) * hours0;
  let hours = hours0;
  for (const c of inputs.termCourses ?? []) {
    if (!c.retake) continue;
    points -= c.retake.oldPoints * c.retake.oldHours;
    hours -= c.retake.oldHours;
  }
  if (hours <= 0) return { gpa: null, hours: 0, points: 0 };
  return { gpa: points / hours, hours, points };
}

/** (target × (pastHours + termHours) − currentGpa × pastHours) ÷ termHours; null when there are no term hours. */
export function neededTermAverage(target, currentGpa, pastHours, termHours) {
  if (!(termHours > 0)) return null;
  const past = currentGpa === null || currentGpa === undefined ? 0 : pastHours;
  return (target * (past + termHours) - (currentGpa ?? 0) * past) / termHours;
}

/** The GPA after this term with these grades (Map or object code -> letter; every term course needs one). */
export function resultingGpa(inputs, grades) {
  const g = grades instanceof Map ? grades : new Map(Object.entries(grades));
  const base = baseOf(inputs);
  let points = base.points;
  let hours = base.hours;
  for (const c of inputs.termCourses ?? []) {
    const p = pointsOf(g.get(c.code));
    if (p === null) continue;
    points += p * c.creditHours;
    hours += c.creditHours;
  }
  return hours ? points / hours : null;
}

const worse = (letter) => PASSING_LETTERS[PASSING_LETTERS.indexOf(letter) + 1] ?? null; // null after D

/**
 * The minimum grade per course to reach the target (lower GPA = better).
 *   locked: [{ code, grade }] the grades the student expects (kept as they are)
 * -> { outcome: 'reachable' | 'already_safe' | 'impossible' | 'no_term_courses', target, needed, grades: [{ code, name,
 *      creditHours, grade, locked }], resultingGpa, bestGpa }
 * reachable: every free course starts at the worst letter that keeps the term average <= needed, then the courses with
 * the most hours (then by code) are loosened one letter at a time while it still holds. Deterministic.
 */
export function planGrades({ target, inputs, locked = [] }) {
  const courses = inputs.termCourses ?? [];
  const termHours = courses.reduce((n, c) => n + c.creditHours, 0);
  if (!courses.length || !(termHours > 0)) return { outcome: 'no_term_courses', target, needed: null, grades: [], resultingGpa: null, bestGpa: null };

  const base = baseOf(inputs);
  const needed = neededTermAverage(target, base.gpa, base.hours, termHours);
  const lockedMap = new Map(locked.map((l) => [l.code, l.grade]));
  const fixed = courses.filter((c) => lockedMap.has(c.code));
  const free = courses.filter((c) => !lockedMap.has(c.code));
  const budget = needed * termHours - fixed.reduce((n, c) => n + pointsOf(lockedMap.get(c.code)) * c.creditHours, 0);
  const freeHours = free.reduce((n, c) => n + c.creditHours, 0);
  const sum = (letters) => free.reduce((n, c) => n + GRADE_POINTS[letters.get(c.code)] * c.creditHours, 0);

  const shape = (letters) => {
    const all = new Map([...lockedMap, ...letters]);
    const gpa = resultingGpa(inputs, all);
    return {
      grades: courses.map((c) => ({ code: c.code, name: c.name, creditHours: c.creditHours, grade: all.get(c.code), locked: lockedMap.has(c.code) })),
      resultingGpa: round2(gpa),
      raw: gpa,
    };
  };

  // everything locked: just the what-if
  if (!free.length) {
    const r = shape(new Map());
    return { outcome: r.raw <= target + EPS ? 'reachable' : 'impossible', target, needed: round2(needed), grades: r.grades, resultingGpa: r.resultingGpa, bestGpa: r.resultingGpa };
  }

  const uniform = (letter) => new Map(free.map((c) => [c.code, letter]));
  if (GRADE_POINTS['A+'] * freeHours > budget + EPS) {
    const best = shape(uniform('A+'));
    return { outcome: 'impossible', target, needed: round2(needed), grades: best.grades, resultingGpa: best.resultingGpa, bestGpa: best.resultingGpa };
  }
  if (GRADE_POINTS.D * freeHours <= budget + EPS) {
    const safe = shape(uniform('D'));
    return { outcome: 'already_safe', target, needed: round2(needed), grades: safe.grades, resultingGpa: safe.resultingGpa, bestGpa: null };
  }

  // the worst single letter for every free course, then loosen the biggest courses first
  let start = 'A+';
  for (const letter of PASSING_LETTERS) if (GRADE_POINTS[letter] * freeHours <= budget + EPS) start = letter;
  const letters = uniform(start);
  const order = [...free].sort((a, b) => b.creditHours - a.creditHours || a.code.localeCompare(b.code));
  for (let changed = true; changed; ) {
    changed = false;
    for (const c of order) {
      const next = worse(letters.get(c.code));
      if (!next) continue;
      const trial = new Map(letters).set(c.code, next);
      if (sum(trial) <= budget + EPS) {
        letters.set(c.code, next);
        changed = true;
      }
    }
  }
  const plan = shape(letters);
  return { outcome: 'reachable', target, needed: round2(needed), grades: plan.grades, resultingGpa: plan.resultingGpa, bestGpa: null };
}

// ---------------------------------------------------------------- retakes (advising)

const RETAKE_LETTERS = ['F', 'FA', 'D', 'D+'];
const NEW_GRADES = { C: GRADE_POINTS.C, B: GRADE_POINTS.B, A: GRADE_POINTS.A };

/**
 * Pure: the courses whose newest attempt is F / FA / D / D+ (unattended counts as F), with the GPA gain if retaken
 * with C / B / A: gain = (old − new) × hours ÷ graded hours (a lower GPA is better, so a gain lowers it).
 * Sorted by the gain with an A (biggest first), then code.
 *   currentAcademicYear: "2026/2027", for the makeup note (a failed attempt this year or last year)
 */
export function retakeRows(records, currentAcademicYear = null) {
  const newest = newestAttempts(records);
  const total = newest.reduce((n, r) => n + (r.creditHours ?? 0), 0);
  if (!total) return [];
  const lastYear = currentAcademicYear ? `${Number(currentAcademicYear.slice(0, 4)) - 1}/${Number(currentAcademicYear.slice(0, 4))}` : null;
  return newest
    .map((r) => ({ ...r, letter: r.status === 'unattended' ? 'F' : r.grade }))
    .filter((r) => RETAKE_LETTERS.includes(r.letter))
    .map((r) => {
      const failed = r.status === 'failed' || r.status === 'unattended';
      const recent = Boolean(currentAcademicYear) && (r.academicYear === currentAcademicYear || r.academicYear === lastYear);
      return {
        code: r.courseCode,
        name: r.course?.name ?? r.courseCode,
        creditHours: r.creditHours,
        grade: r.letter,
        term: `${r.season} ${r.academicYear}`,
        gains: Object.fromEntries(Object.entries(NEW_GRADES).map(([k, p]) => [k, Math.max(0, round2(((r.points - p) * r.creditHours) / total))])),
        makeupInfo:
          failed && recent
            ? 'A makeup exam may be possible within one year of this attempt (a first makeup always; a second makeup only with one or two failed courses). Check with your advisor.'
            : null,
      };
    })
    .sort((a, b) => b.gains.A - a.gains.A || a.code.localeCompare(b.code));
}

/** retakeRows for this advising student's records. */
export async function retakeImpact(user) {
  const [records, term] = await Promise.all([
    AcademicRecord.find({ student: user._id }).populate('course', 'name').lean(),
    findCurrentTerm().lean(),
  ]);
  return retakeRows(records, term?.academicYear ?? null);
}
