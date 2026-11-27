import { User, AcademicRecord, AdvisorAssignment, CourseOffering } from '../../models/index.js';
import { env } from '../../config/env.js';
import { ADVISING_REASONS } from '../../constants/enums.js';
import { studentEmail } from '../data/users.js';
import seedTestData from '../testData.js';

/**
 * MODULE 6 SEED (reqs 62, 63, 70-74). Only the Module 6 owner edits this file.
 * One extra advising student, Yara Mohsen, with NO schedule for the current term, so the whole draft builder
 * can be shown live from the start:
 *   62  create her draft (no schedule yet, before the advising deadline)
 *   63  CSEN 301 is mandatory (failed in Winter 2025/2026) and has a published offering this term
 *   70  eligible: ELCT 301, CSEN 501, MATH 501, CSEN 701, CSEN 703, CSEN 605, CSEN 502, DMET 501, CSEN 704 (published, CS semester 7 or below, prerequisites met)
 *   71  add any of them; 72 remove it again (no slots, so no seats change)
 *   71  allowance: CS semester 7 on probation = 21 hours (28 less 25%, rounded up).
 *       CSEN 301 (6) + ELCT 301 (6) + CSEN 501 (6) = 18, so adding MATH 501 (4) -> 22 is refused.
 * Her advisor is Dr. Ahmed Mansour, so it also works when signed in as that advisor.
 * Runs LAST, so no other module's seed sees or changes her. It then adds the test students and the future terms (seed/testData.js).
 */
const STUDENT = { fullName: 'Yara Mohsen', studentId: '58-16871', major: 'CS', currentSemester: 7, studyGroup: '7CS2', gpa: 3.8 };

// [academicYear, season, course code, status, grade]
const RECORDS = [
  ['2023/2024', 'Winter', 'CSEN 102', 'passed', 'C'],
  ['2023/2024', 'Winter', 'MATH 103', 'passed', 'D'],
  ['2023/2024', 'Spring', 'CSEN 202', 'passed', 'C-'],
  ['2023/2024', 'Spring', 'MATH 203', 'passed', 'D'],
  ['2025/2026', 'Winter', 'CSEN 301', 'failed', 'F'],
];

// The demo above only works if these have a published offering this term (Module 7's seed)
const NEEDS_PUBLISHED = ['CSEN 301', 'ELCT 301', 'CSEN 501', 'MATH 501'];

export default async function seedM06(ctx) {
  // Self-check first: fail loudly if Module 7's offerings change under us
  const published = await CourseOffering.find({ term: ctx.currentTerm._id, isPublished: true })
    .populate('course', 'code')
    .lean();
  const publishedCodes = new Set(published.map((o) => o.course?.code));
  const missing = NEEDS_PUBLISHED.filter((code) => !publishedCodes.has(code));
  if (missing.length) {
    throw new Error(`Module 6 seed: these need a published offering this term: ${missing.join(', ')}`);
  }

  const advisor = ctx.advisors[0]; // Dr. Ahmed Mansour
  const student = await User.create({
    fullName: STUDENT.fullName,
    email: studentEmail(STUDENT.fullName),
    role: 'student',
    password: env.SEED_PASSWORD,
    student: {
      studentId: STUDENT.studentId,
      studentType: 'advising',
      major: STUDENT.major,
      currentSemester: STUDENT.currentSemester,
      studyGroup: STUDENT.studyGroup,
      gpa: STUDENT.gpa,
      academicStanding: 'probation', // GPA 3.80 >= 3.70
      consecutiveProbationSemesters: 1,
      completedHours: 28, // the passed rows below
      enrollmentStatus: 'active',
      advisingReasons: [ADVISING_REASONS.PROBATION],
      assignedAdvisor: advisor._id,
      walletBalance: 0,
      workflow: {
        status: 'Not Started',
        blockingStep: 'Advisor must create the draft schedule',
        pendingRequestTypes: [],
        updatedAt: new Date(),
      },
    },
  });

  // Module 5 keeps the advisor history here as well as on the student
  await AdvisorAssignment.create({
    student: student._id,
    advisor: advisor._id,
    action: 'assigned',
    performedBy: ctx.coordinator._id,
  });

  await AcademicRecord.insertMany(
    RECORDS.map(([academicYear, season, code, status, grade]) => {
      const course = ctx.courseByCode[code];
      if (!course) throw new Error(`Module 6 seed: course "${code}" is not in seed/data/courses.js`);
      return {
        student: student._id,
        course: course._id,
        courseCode: code,
        creditHours: course.creditHours,
        academicYear,
        season,
        status,
        grade,
      };
    })
  );

  await seedTestData(ctx); // the future terms and the test students (last, so nothing else sees them)
}
