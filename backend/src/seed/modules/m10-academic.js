import { AcademicRecord, User } from '../../models/index.js';
import { PROBATION_GPA, RESULT_SEASONS } from '../../constants/enums.js';

/**
 * Seed data for Academic History & Transcripts (Module 10). Only this module's owner edits this file.
 * ctx = { users, advisors, advisingStudents, normalStudents, admin, coordinator, courses, courseByCode, terms, currentTerm }
 *
 * One AcademicRecord row per course attempt for each of the 10 advising students:
 *  - passed / failed / unattended results for every past term, including first and second makeups
 *  - in_progress rows for the current term (Winter 2026/2027)
 * The grades are chosen so each student's stored GPA and completed hours are reproduced. A self-check below
 * recalculates both and stops the seed (before inserting anything) if they drift.
 *
 * Rules the rows follow (agreed for Module 10):
 *  - GPA: passed courses with their passing grade + every course never passed, once, at 5.0.
 *    A fail that was passed later is not counted. In-progress rows never count.
 *  - Every student has a first makeup. A second makeup only when the student has one or two failed
 *    courses (unattended counts as failed), req 64.
 *  - "More than two failed courses" means in one season (req 59).
 *  - Hamza Wael and Rana Magdy (semester 9) cannot reach the base seed's 240 hours, and Malak Hany has not taken PHYSt 301
 *    (it needs PHYS 202), so their completedHours is set to their real total. Nothing else on any user is changed.
 */

const [WINTER, SPRING, SUMMER, FIRST_MAKEUP, SECOND_MAKEUP] = RESULT_SEASONS;

// GUC scale: 0.7 best, 5.0 worst (best value of each range).
const GRADE_POINTS = {
  'A+': 0.7, A: 1.0, 'A-': 1.3, 'B+': 1.7, B: 2.0, 'B-': 2.3, 'C+': 2.7, C: 3.0, 'C-': 3.3, 'D+': 3.7, D: 4.0, F: 5.0, FA: 5.0,
};
const FAIL_POINTS = 5.0;

// Grade codes used in the table: 'U' = unattended (stored with grade 'F'), 'IP' = in progress, F / FA = failed.
const UNATTENDED = 'U';
const IN_PROGRESS = 'IP';

// Real totals for the two semester-9 students (see the header comment).
const COMPLETED_HOURS_OVERRIDE = { 'Hamza Wael': 204, 'Rana Magdy': 207, 'Malak Hany': 175 };

// ---------------------------------------------------------------- curriculum per semester (seed/data/courses.js)

const S1 = ['CSEN 102', 'MATH 103', 'CHEMp 102', 'CHEMt 102', 'PHYS 101', 'EDPT 201', 'AS 102', 'DE 101'];
const S2 = ['MATH 203', 'PHYS 202', 'CSEN 202', 'ENGD 301', 'ELCT 201', 'SM 101', 'DE 202'];
const S3 = ['MATH 301', 'PHYSp 301', 'PHYSt 301', 'ELCT 301', 'CSEN 301', 'CPS 402', 'DE 303'];
const S4 = ['MATH 401', 'CSEN 403', 'CSIS 402', 'CSEN 401', 'ELCT 401', 'COMM 401', 'RPW 401', 'DE 404'];
const S5_BOTH = ['MATH 501', 'DMET 501', 'CSEN 501', 'CSEN 503', 'CSEN 605'];
const S5_CS = [...S5_BOTH, 'CSEN 502'];
const S5_DMET = [...S5_BOTH, 'DMET 502'];
const S6_BOTH = ['CSEN 601', 'CSEN 602', 'MNGT 601', 'DMET 602'];
const S6_CS = [...S6_BOTH, 'CSEN 603', 'CSEN 604'];
const S6_DMET = [...S6_BOTH, 'DMET 601', 'DMET 603'];
const S7_CS = ['CSEN 701', 'DMET 502', 'CSEN 703', 'CSEN 702', 'CSEN 704'];
const S7_DMET = ['CSEN 701', 'DMET 702', 'DMET 703', 'DMET 704', 'DMET 706'];
const S9_CS = ['DMET 901', 'CSEN 901', 'CSEN 903'];
const S9_DMET = ['DMET 901', 'DMET 902', 'DMET 904'];

/**
 * Same grade for every course in `codes`, with exceptions.
 * An exception set to null leaves that course out of the term.
 *   g(S2, 'C+', { 'PHYS 202': 'F', 'DE 202': null })
 */
function g(codes, grade, exceptions = {}) {
  const out = {};
  for (const code of codes) {
    const value = code in exceptions ? exceptions[code] : grade;
    if (value !== null) out[code] = value;
  }
  return out;
}

// ---------------------------------------------------------------- the attempts: [academicYear, season, { code: grade }]

const RECORDS = {
  'Youssef Ibrahim': [
    ['2023/2024', WINTER, g(S1, 'D+', { 'CSEN 102': 'D', 'MATH 103': 'D', 'PHYS 101': 'D', 'AS 102': 'C' })],
    ['2023/2024', SPRING, g(S2, 'D+', { 'MATH 203': 'F', 'SM 101': 'C' })],
    ['2023/2024', FIRST_MAKEUP, { 'MATH 203': 'D' }],
    ['2024/2025', WINTER, g(S3, 'D+', { 'PHYSt 301': 'F', 'ELCT 301': 'D', 'CSEN 301': 'D', 'CPS 402': 'C' })],
    ['2024/2025', FIRST_MAKEUP, { 'PHYSt 301': 'F' }],
    ['2024/2025', SPRING, g(S4, 'D+', { 'RPW 401': null })],
    ['2024/2025', SUMMER, { 'RPW 401': 'C' }],
    ['2025/2026', WINTER, g(S5_CS, 'D')],
    ['2025/2026', SECOND_MAKEUP, { 'PHYSt 301': 'F' }],
    ['2025/2026', SPRING, g(S6_CS, 'D')],
    ['2026/2027', WINTER, g(S7_CS, IN_PROGRESS)],
  ],

  'Malak Hany': [
    ['2023/2024', WINTER, g(S1, 'C')],
    ['2023/2024', SPRING, g(S2, 'C+', { 'PHYS 202': 'F' })],
    ['2023/2024', FIRST_MAKEUP, { 'PHYS 202': 'F' }],
    ['2024/2025', WINTER, g(S3, 'C', { 'PHYSt 301': null })], // PHYSt 301 needs PHYS 202, which she has not passed, so she has not taken it
    ['2024/2025', SPRING, g(S4, 'C+', { 'MATH 401': 'F', 'CSEN 403': 'F', 'ELCT 401': 'F' })],
    ['2024/2025', FIRST_MAKEUP, { 'MATH 401': 'D+', 'CSEN 403': 'D', 'ELCT 401': 'C-' }],
    ['2025/2026', WINTER, g(S5_DMET, 'C+')],
    ['2025/2026', SPRING, g(S6_DMET, 'C+')],
    ['2026/2027', WINTER, g(S7_DMET, IN_PROGRESS)],
  ],

  'Seif Abdelrahman': [
    ['2024/2025', WINTER, g(S1, 'C+', { 'EDPT 201': UNATTENDED, 'DE 101': 'C' })],
    ['2024/2025', SPRING, g(S2, 'C', { 'DE 202': 'F' })],
    ['2024/2025', FIRST_MAKEUP, { 'DE 202': 'D' }],
    ['2025/2026', WINTER, g(S3, 'C+', { 'DE 303': UNATTENDED })],
    ['2025/2026', SPRING, g(S4, 'C', { 'COMM 401': 'F' })],
    ['2025/2026', FIRST_MAKEUP, { 'COMM 401': 'F' }],
    ['2026/2027', WINTER, g(S5_CS, IN_PROGRESS)],
  ],

  // Undeclared major: only courses common to CS and DMET.
  'Farida Mostafa': [
    ['2025/2026', WINTER, g(S1, 'B', { 'AS 102': 'B-' })],
    ['2025/2026', SPRING, g(S2, 'B-', { 'CSEN 202': 'F' })],
    ['2025/2026', FIRST_MAKEUP, { 'CSEN 202': 'F' }],
    ['2026/2027', WINTER, g(S3, IN_PROGRESS, { 'CSEN 301': null })], // CSEN 202 (prerequisite) not passed
  ],

  'Hamza Wael': [
    ['2022/2023', WINTER, g(S1, 'D+')],
    ['2022/2023', SPRING, g(S2, 'D', { 'MATH 203': 'D+', 'CSEN 202': 'D+', 'SM 101': null })],
    ['2022/2023', SUMMER, { 'SM 101': 'D' }],
    ['2023/2024', WINTER, g(S3, 'D', { 'MATH 301': 'F' })],
    ['2023/2024', FIRST_MAKEUP, { 'MATH 301': 'F' }],
    ['2023/2024', SPRING, g(S4, 'D', { 'MATH 401': null })], // MATH 401 needs MATH 301
    ['2024/2025', WINTER, { 'MATH 301': 'D', ...g(S5_CS, 'D') }], // MATH 301 retaken and passed
    ['2024/2025', SPRING, { 'MATH 401': 'D', ...g(S6_CS, 'D') }],
    ['2025/2026', WINTER, g(S7_CS, 'D', { 'CSEN 703': 'F', 'CSEN 702': 'F', 'CSEN 704': 'F' })],
    ['2025/2026', FIRST_MAKEUP, { 'CSEN 703': 'D', 'CSEN 704': 'D+', 'CSEN 702': 'F' }],
    // Spring 2025/2026: bachelor semester, no course results
    ['2026/2027', WINTER, g([...S9_CS, 'CSEN 1121', 'DMET 1061'], IN_PROGRESS)],
  ],

  'Jana Tamer': [
    ['2023/2024', WINTER, g(S1, 'B')],
    ['2023/2024', SPRING, g(S2, 'B-', { 'DE 202': null })],
    ['2023/2024', SUMMER, { 'DE 202': 'B-' }],
    ['2024/2025', WINTER, g(S3, 'B', { 'MATH 301': 'B-', 'PHYSt 301': 'F' })],
    ['2024/2025', FIRST_MAKEUP, { 'PHYSt 301': 'F' }],
    ['2024/2025', SPRING, g(S4, 'B-')],
    ['2025/2026', WINTER, g(S5_DMET, 'B')],
    ['2025/2026', SECOND_MAKEUP, { 'PHYSt 301': 'F' }],
    ['2025/2026', SPRING, g(S6_DMET, 'B')],
    ['2026/2027', WINTER, g(S7_DMET, IN_PROGRESS)],
  ],

  'Ali Ashraf': [
    ['2025/2026', WINTER, g(S1, 'C-', { 'MATH 103': 'F', 'DE 101': 'D+' })],
    ['2025/2026', FIRST_MAKEUP, { 'MATH 103': 'D' }], // Winter makeup
    ['2025/2026', SPRING, g(S2, 'D+', { 'CSEN 202': 'F' })],
    ['2025/2026', FIRST_MAKEUP, { 'CSEN 202': 'F' }], // Spring makeup
    ['2026/2027', WINTER, g(S3, IN_PROGRESS, { 'CSEN 301': null })], // CSEN 202 (prerequisite) not passed
  ],

  'Rana Magdy': [
    ['2022/2023', WINTER, g(S1, 'C+')],
    ['2022/2023', SPRING, g(S2, 'C+')],
    ['2023/2024', WINTER, g(S3, 'C+')],
    ['2023/2024', SPRING, g(S4, 'C+', { 'DE 404': UNATTENDED })],
    ['2024/2025', WINTER, g(S5_DMET, 'B-')],
    ['2024/2025', SPRING, g(S6_DMET, 'B-', { 'MNGT 601': UNATTENDED, 'DMET 601': 'C+' })],
    ['2025/2026', WINTER, g(S7_DMET, 'B-', { 'DMET 704': 'F' })],
    ['2025/2026', FIRST_MAKEUP, { 'DMET 704': 'C-' }],
    ['2025/2026', SPRING, { 'DMET 1072': 'B-' }], // bachelor semester + one elective
    ['2026/2027', WINTER, g([...S9_DMET, 'DMET 1050'], IN_PROGRESS)],
  ],

  'Mostafa Gamal': [
    ['2024/2025', WINTER, g(S1, 'C')],
    ['2024/2025', SPRING, g(S2, 'C')],
    ['2025/2026', WINTER, g(S3, 'C', { 'MATH 301': 'C-', 'ELCT 301': 'C-', 'CSEN 301': 'C-', 'PHYSt 301': 'F' })],
    ['2025/2026', FIRST_MAKEUP, { 'PHYSt 301': 'F' }], // Winter makeup
    ['2025/2026', SPRING, g(S4, 'C-', { 'MATH 401': 'F', 'CSEN 401': 'F' })],
    ['2025/2026', FIRST_MAKEUP, { 'MATH 401': 'F', 'CSEN 401': 'F' }], // Spring makeup
    ['2026/2027', WINTER, g(S5_CS, IN_PROGRESS)],
  ],

  // Enrollment inactive: no in-progress rows for the current term.
  'Nada Essam': [
    ['2025/2026', WINTER, g(S1, 'C', { 'MATH 103': 'F', 'PHYS 101': 'F', 'CHEMt 102': 'F', 'CHEMp 102': 'F', 'CSEN 102': 'C-', 'DE 101': 'C-' })],
    ['2025/2026', FIRST_MAKEUP, { 'MATH 103': 'D', 'PHYS 101': 'D+', 'CHEMt 102': 'F', 'CHEMp 102': 'F' }],
    ['2025/2026', SPRING, g(S2, 'C')],
  ],
};

// ---------------------------------------------------------------- helpers (you don't need to edit these)

/** A table cell -> the stored { grade, status }. */
function toResult(code) {
  if (code === IN_PROGRESS) return { grade: null, status: 'in_progress' };
  if (code === UNATTENDED) return { grade: 'F', status: 'unattended' };
  if (!(code in GRADE_POINTS)) throw new Error(`Module 10 seed: unknown grade "${code}"`);
  return { grade: code, status: code === 'F' || code === 'FA' ? 'failed' : 'passed' };
}

/** Overall GPA and passed hours from a student's rows, with the rules in the header comment. */
function summarize(rows) {
  const byCourse = new Map();
  for (const r of rows) {
    if (r.status === 'in_progress') continue;
    byCourse.set(r.courseCode, [...(byCourse.get(r.courseCode) ?? []), r]);
  }
  let points = 0;
  let gpaHours = 0;
  let passedHours = 0;
  for (const attempts of byCourse.values()) {
    const passed = attempts.find((a) => a.status === 'passed');
    const hours = attempts[0].creditHours;
    points += (passed ? GRADE_POINTS[passed.grade] : FAIL_POINTS) * hours;
    gpaHours += hours;
    if (passed) passedHours += hours;
  }
  return { gpa: gpaHours ? points / gpaHours : null, passedHours };
}

export default async function seed(ctx) {
  const studentByName = Object.fromEntries(ctx.advisingStudents.map((s) => [s.fullName, s]));
  const docs = [];

  for (const [name, terms] of Object.entries(RECORDS)) {
    const student = studentByName[name];
    if (!student) throw new Error(`Module 10 seed: advising student "${name}" is not in seed/data/users.js`);

    const rows = [];
    for (const [academicYear, season, grades] of terms) {
      for (const [code, cell] of Object.entries(grades)) {
        const course = ctx.courseByCode[code];
        if (!course) throw new Error(`Module 10 seed: course "${code}" is not in seed/data/courses.js`);
        rows.push({
          student: student._id,
          course: course._id,
          courseCode: course.code,
          creditHours: course.creditHours,
          academicYear,
          season,
          ...toResult(cell),
        });
      }
    }

    // Self-check: the rows must reproduce the stored GPA (±0.05, same side of 3.70) and the completed hours.
    const { gpa, passedHours } = summarize(rows);
    const storedGpa = student.student.gpa;
    const expectedHours = COMPLETED_HOURS_OVERRIDE[name] ?? student.student.completedHours;
    if (Math.abs(gpa - storedGpa) > 0.05 || gpa >= PROBATION_GPA !== storedGpa >= PROBATION_GPA) {
      throw new Error(`Module 10 seed: ${name} GPA ${gpa.toFixed(3)} does not match the stored ${storedGpa}`);
    }
    if (passedHours !== expectedHours) {
      throw new Error(`Module 10 seed: ${name} passed ${passedHours} h, expected ${expectedHours} h`);
    }
    console.log(`    ${name.padEnd(18)} GPA ${gpa.toFixed(3)} (stored ${storedGpa}) · ${passedHours} h · ${rows.length} rows`);

    docs.push(...rows);
  }

  const missing = ctx.advisingStudents.filter((s) => !RECORDS[s.fullName]);
  if (missing.length) throw new Error(`Module 10 seed: no records for ${missing.map((s) => s.fullName).join(', ')}`);

  await AcademicRecord.insertMany(docs);

  for (const [name, hours] of Object.entries(COMPLETED_HOURS_OVERRIDE)) {
    await User.updateOne({ _id: studentByName[name]._id }, { $set: { 'student.completedHours': hours } });
  }
}
