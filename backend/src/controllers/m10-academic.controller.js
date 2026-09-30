import mongoose from 'mongoose';
import { User, Course, AcademicRecord } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { paging } from '../utils/query.js';
import { ROLES, STUDENT_TYPES, RESULT_SEASONS, SEASONS } from '../constants/enums.js';

/**
 * MODULE 10: Academic History & Transcripts (reqs 54, 55, 56, 61).
 * Everything is derived from AcademicRecord rows (one row per course attempt). Nothing here writes to the database.
 * Only the Module 10 owner edits this file.
 */

const [WINTER, SPRING, SUMMER, FIRST_MAKEUP, SECOND_MAKEUP] = RESULT_SEASONS;

// MAJORS / COURSE_TYPES in constants/enums.js are plain arrays without named constants.
const UNDECLARED_MAJOR = 'UNDECLARED';
const ELECTIVE = 'elective';

// GUC scale: 0.7 best, 5.0 worst (best value of each range). Unattended counts as F.
const GRADE_POINTS = {
  'A+': 0.7, A: 1.0, 'A-': 1.3, 'B+': 1.7, B: 2.0, 'B-': 2.3, 'C+': 2.7, C: 3.0, 'C-': 3.3, 'D+': 3.7, D: 4.0, F: 5.0, FA: 5.0,
};
const UNATTENDED_POINTS = 5.0;

// Transcript sections of one academic year, in display order (there is no Summer makeup).
const SECTIONS = [
  { key: 'winter', label: 'Winter' },
  { key: 'winter_makeup', label: 'Winter makeup' },
  { key: 'spring', label: 'Spring' },
  { key: 'summer', label: 'Summer' },
  { key: 'spring_makeup', label: 'Spring makeup' },
];
const SECTION_INDEX = Object.fromEntries(SECTIONS.map((s, i) => [s.key, i]));
const SECTION_LABEL = Object.fromEntries(SECTIONS.map((s) => [s.key, s.label]));
const REGULAR_SECTION = { [WINTER]: 'winter', [SPRING]: 'spring', [SUMMER]: 'summer' };
const MAKEUP_KIND = { [FIRST_MAKEUP]: 'first', [SECOND_MAKEUP]: 'second' };

// The Excel curriculum lists "Elective I" and "Elective II" in semesters 9 and 10 (2 lecture + 2 tutorial hours each).
const ELECTIVE_SLOTS = [
  { semester: 9, name: 'Elective I' },
  { semester: 9, name: 'Elective II' },
  { semester: 10, name: 'Elective I' },
  { semester: 10, name: 'Elective II' },
];
const ELECTIVE_SLOT_HOURS = 4;
const ELECTIVE_SLOT_SEASONS = [SEASONS[0], SEASONS[1]]; // Winter, Spring (same as the elective catalogue courses)

// Sprint 1 decision: the bachelor project is defined here only (not in the catalogue) and is ALWAYS remaining.
// This may change once bachelor-project eligibility (reqs 59, 60) is built.
const BACHELOR_PROJECT = {
  kind: 'bachelor',
  semester: 8,
  courseCode: '—',
  courseName: 'Bachelor project',
  creditHours: 2,
  prerequisites: [],
  prerequisitesText: 'All semester 1–6 courses and all English courses including RPW',
  offeringSeasons: [WINTER, SPRING],
};

// ---------------------------------------------------------------- shared helpers

/**
 * The advising student the request is about, or a clear error.
 * - Advising student: only themselves, via "me" or their own _id (never another student's id).
 * - Advisor (active, checked by the route) / coordinator: any ADVISING student by _id.
 */
async function resolveStudent(req) {
  const { studentId } = req.params;

  if (req.user.role === ROLES.STUDENT) {
    if (req.user.student?.studentType !== STUDENT_TYPES.ADVISING) {
      throw new ApiError(403, 'Only advising students have an academic history page');
    }
    if (studentId !== 'me' && studentId !== String(req.user._id)) {
      throw new ApiError(403, 'You can only view your own academic history');
    }
    await req.user.populate({ path: 'student.assignedAdvisor', select: 'fullName' });
    return req.user;
  }

  if (!mongoose.isValidObjectId(studentId)) throw new ApiError(400, 'Invalid student id');
  const student = await User.findOne({
    _id: studentId,
    role: ROLES.STUDENT,
    'student.studentType': STUDENT_TYPES.ADVISING,
  }).populate({ path: 'student.assignedAdvisor', select: 'fullName' });
  if (!student) throw new ApiError(404, 'Advising student not found');
  return student;
}

/** The student fields every Module 10 response starts with. */
const studentView = (s) => {
  const advisor = s.student.assignedAdvisor;
  return {
    _id: s._id,
    fullName: s.fullName,
    email: s.email,
    studentId: s.student.studentId,
    faculty: s.student.faculty,
    major: s.student.major,
    currentSemester: s.student.currentSemester,
    gpa: s.student.gpa ?? null,
    completedHours: s.student.completedHours,
    advisor: advisor ? { _id: advisor._id, fullName: advisor.fullName } : null,
  };
};

/** "2025/2026" -> "2024/2025" */
function previousYear(academicYear) {
  const [start, end] = academicYear.split('/').map(Number);
  return `${start - 1}/${end - 1}`;
}

const isFinalFail = (r) => r.status === 'failed' || r.status === 'unattended';

/**
 * Gives every attempt its transcript section and a sortable position in time.
 * A makeup row sits in the makeup of the season of the student's original failed/unattended REGULAR attempt of
 * that course: first makeup -> the latest such attempt in the same academic year, second makeup -> in the year
 * before (the second makeup is one year after the first). A Summer origin goes to "Spring makeup" (it comes
 * after Summer); no origin found -> "Winter makeup". The seed produces neither case.
 */
function placeAttempts(records) {
  return records.map((r) => {
    let sectionKey = REGULAR_SECTION[r.season];
    const makeup = MAKEUP_KIND[r.season] ?? null;

    if (makeup) {
      const originYear = makeup === 'first' ? r.academicYear : previousYear(r.academicYear);
      const origin = records
        .filter((o) => REGULAR_SECTION[o.season] && o.courseCode === r.courseCode && o.academicYear === originYear && isFinalFail(o))
        .sort((a, b) => SECTION_INDEX[REGULAR_SECTION[b.season]] - SECTION_INDEX[REGULAR_SECTION[a.season]])[0];
      sectionKey = origin?.season === WINTER || !origin ? 'winter_makeup' : 'spring_makeup';
    }

    const order = Number(r.academicYear.slice(0, 4)) * 10 + SECTION_INDEX[sectionKey];
    return { ...r, sectionKey, makeup, order };
  });
}

/** "Winter 2024/2025" or, for a makeup, "Spring makeup (first) 2024/2025". */
const termLabel = (a) =>
  a.makeup ? `${SECTION_LABEL[a.sectionKey]} (${a.makeup}) ${a.academicYear}` : `${a.season} ${a.academicYear}`;

/** All attempts of a student, placed and sorted oldest first. */
async function loadAttempts(studentId) {
  const records = await AcademicRecord.find({ student: studentId })
    .populate('course', 'code name creditHours courseType prerequisites offeringSeasons recommendedFor')
    .lean();
  return placeAttempts(records).sort((a, b) => a.order - b.order || a.courseCode.localeCompare(b.courseCode));
}

// ---------------------------------------------------------------- GET /api/academic/:studentId/history   (req 54)

/**
 *   GET /api/academic/me/history              (advising student)
 *   GET /api/academic/<student _id>/history   (advisor, coordinator)
 * 200 { student, completed, current, remaining: { declared, items }, transcriptYears }
 * 400 invalid id · 403 not allowed · 404 not an advising student
 */
export const getHistory = asyncHandler(async (req, res) => {
  const student = await resolveStudent(req);
  const attempts = await loadAttempts(student._id);

  // Completed: one row per course, from its passing attempt. Current: in-progress rows (never under remaining).
  const completed = [];
  const passedCodes = new Set();
  for (const a of attempts) {
    if (a.status !== 'passed' || passedCodes.has(a.courseCode)) continue;
    passedCodes.add(a.courseCode);
    completed.push({
      courseCode: a.courseCode,
      courseName: a.course?.name ?? a.courseCode,
      creditHours: a.creditHours,
      grade: a.grade,
      academicYear: a.academicYear,
      season: a.season,
      termLabel: termLabel(a),
    });
  }
  const inProgress = attempts.filter((a) => a.status === 'in_progress');
  const current = inProgress.map((a) => ({
    courseCode: a.courseCode,
    courseName: a.course?.name ?? a.courseCode,
    creditHours: a.creditHours,
    academicYear: a.academicYear,
    season: a.season,
    termLabel: termLabel(a),
  }));
  const currentCodes = new Set(inProgress.map((a) => a.courseCode));

  const transcriptYears = [...new Set(attempts.filter((a) => a.status !== 'in_progress').map((a) => a.academicYear))].sort().reverse();

  const { major } = student.student;
  let remaining = { declared: false, items: [] };
  if (major !== UNDECLARED_MAJOR) {
    const curriculum = await Course.find({ 'recommendedFor.major': major, courseType: { $ne: ELECTIVE } }).lean();
    const items = curriculum
      .filter((c) => !passedCodes.has(c.code) && !currentCodes.has(c.code))
      .map((c) => ({
        kind: 'course',
        semester: c.recommendedFor.find((r) => r.major === major).semester,
        courseCode: c.code,
        courseName: c.name,
        creditHours: c.creditHours,
        prerequisites: c.prerequisites,
        offeringSeasons: c.offeringSeasons,
      }));

    // Each passed or in-progress elective course fills one slot, in slot order.
    const electivesTaken = new Set(
      attempts.filter((a) => a.course?.courseType === ELECTIVE && (a.status === 'passed' || a.status === 'in_progress')).map((a) => a.courseCode)
    ).size;
    for (const slot of ELECTIVE_SLOTS.slice(electivesTaken)) {
      items.push({
        kind: 'elective',
        semester: slot.semester,
        courseCode: '—',
        courseName: `${slot.name} (semester ${slot.semester})`,
        creditHours: ELECTIVE_SLOT_HOURS,
        prerequisites: [],
        offeringSeasons: ELECTIVE_SLOT_SEASONS,
      });
    }

    items.push(BACHELOR_PROJECT);

    // By semester, courses before elective slots, then by code (slots keep their I, II order).
    const kindRank = (i) => (i.kind === 'elective' ? 1 : 0);
    items.sort(
      (a, b) =>
        a.semester - b.semester ||
        kindRank(a) - kindRank(b) ||
        (a.kind === 'elective' ? a.courseName.localeCompare(b.courseName) : a.courseCode.localeCompare(b.courseCode))
    );
    remaining = { declared: true, items };
  }

  res.json({ student: studentView(student), completed, current, remaining, transcriptYears });
});

// ---------------------------------------------------------------- GET /api/academic/:studentId/transcript   (reqs 55, 56)

const YEAR_REGEX = /^\d{4}\/\d{4}$/;

/** Grade shown on the transcript: unattended courses always show "F". */
const displayGrade = (a) => (a.status === 'unattended' ? 'F' : a.grade);
const gradePoints = (a) => (a.status === 'unattended' ? UNATTENDED_POINTS : GRADE_POINTS[a.grade]);

/**
 *   GET /api/academic/me/transcript?year=2024/2025
 *   GET /api/academic/<student _id>/transcript?year=2024/2025
 * Final results (passed / failed / unattended) of one academic year, in the sections
 * Winter -> Winter makeup -> Spring -> Summer -> Spring makeup (a section only appears if it has results).
 * Each section has a credit-hour weighted GPA that includes every fail in that section.
 * The frontend builds the PDF (req 56) from this same response, so a student can only export their own.
 * 200 { student, academicYear, sections: [{ key, label, gpa, creditHours, rows }] }
 * 400 missing / badly formatted year · 404 no results in that year · + the history errors
 */
export const getTranscript = asyncHandler(async (req, res) => {
  const academicYear = String(req.query.year ?? '').trim();
  if (!academicYear) throw new ApiError(400, 'Choose an academic year, e.g. ?year=2025/2026');
  if (!YEAR_REGEX.test(academicYear)) throw new ApiError(400, 'The academic year must look like 2025/2026');

  const student = await resolveStudent(req);
  const attempts = (await loadAttempts(student._id)).filter((a) => a.status !== 'in_progress' && a.academicYear === academicYear);
  if (attempts.length === 0) throw new ApiError(404, `No transcript results for ${academicYear}`);

  const sections = SECTIONS.map(({ key, label }) => {
    const inSection = attempts.filter((a) => a.sectionKey === key);
    const creditHours = inSection.reduce((sum, a) => sum + a.creditHours, 0);
    const points = inSection.reduce((sum, a) => sum + gradePoints(a) * a.creditHours, 0);
    return {
      key,
      label,
      creditHours,
      gpa: creditHours ? Number((points / creditHours).toFixed(2)) : null,
      rows: inSection.map((a) => {
        const courseName = a.course?.name ?? a.courseCode;
        return {
          courseCode: a.courseCode,
          courseName,
          displayName: a.makeup ? `${courseName} (${a.makeup} makeup)` : courseName,
          creditHours: a.creditHours,
          grade: displayGrade(a),
          status: a.status,
          makeup: a.makeup,
        };
      }),
    };
  }).filter((s) => s.rows.length > 0);

  res.json({ student: studentView(student), academicYear, sections });
});

// ---------------------------------------------------------------- GET /api/academic/:studentId/mandatory-candidates   (req 61)

/**
 *   GET /api/academic/<student _id>/mandatory-candidates     (advisor, coordinator)
 * Courses never passed whose latest attempt is failed or unattended. They are mandatory unless an approved
 * removal applies (removal requests arrive in Sprint 2, so none are applied yet).
 * A course whose latest attempt is in progress is not a candidate.
 * 200 { items: [{ courseCode, courseName, creditHours, reason, season, academicYear, whenLabel }], total, page, limit }
 */
export const getMandatoryCandidates = asyncHandler(async (req, res) => {
  const student = await resolveStudent(req);
  const attempts = await loadAttempts(student._id); // oldest first

  const byCourse = new Map();
  for (const a of attempts) byCourse.set(a.courseCode, [...(byCourse.get(a.courseCode) ?? []), a]);

  const candidates = [];
  for (const courseAttempts of byCourse.values()) {
    if (courseAttempts.some((a) => a.status === 'passed')) continue;
    const latest = courseAttempts.at(-1);
    if (!isFinalFail(latest)) continue;
    candidates.push({
      courseCode: latest.courseCode,
      courseName: latest.course?.name ?? latest.courseCode,
      creditHours: latest.creditHours,
      reason: latest.status === 'unattended' ? 'Unattended' : 'Failed',
      season: latest.season,
      academicYear: latest.academicYear,
      whenLabel: termLabel(latest),
    });
  }
  candidates.sort((a, b) => a.academicYear.localeCompare(b.academicYear) || a.courseCode.localeCompare(b.courseCode));

  const { page, limit, skip } = paging(req.query, { defaultLimit: 100 });
  res.json({ items: candidates.slice(skip, skip + limit), total: candidates.length, page, limit });
});
