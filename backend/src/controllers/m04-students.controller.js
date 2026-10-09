import mongoose from 'mongoose';
import { User } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { paging, studentSearch, toArray } from '../utils/query.js';
import { ROLES, STUDENT_TYPES } from '../constants/enums.js';
import { STUDENT_ADVISOR_FIELDS, studentView, advisorHistoryOf } from '../services/students.js';

/**
 * MODULE 4: Student Directory (Coordinator / Administrator).
 * ONE list for every GUC student, Normal and Advising (the Coordinator's former "Advising Students" page is merged
 * into it). Students are shaped by services/students.js, the same shape Module 5 returns.
 * Workflow status and blocking step are stored on the student by the actions that change them (derived, never
 * typed into a form); this module only reads them.
 * Only the Module 4 owner edits this file.
 */

const STUDENT = { role: ROLES.STUDENT };

// ---------------------------------------------------------------- GET /api/students   (reqs 6, 7, 8)

/**
 *   GET /api/students?search=&type=normal,advising&advisor=none,<advisorId>&major=&semester=&standing=
 *                    &status=&blockingStep=&active=true,false&reason=&pendingType=&page=1&limit=20
 *   - search        student ID, full name or GUC email (req 7), case-insensitive
 *   - type          student type; advisor "none" = advising students without an advisor        (req 8)
 *   - major, semester, standing (academic standing), status (workflow status), blockingStep,
 *     active (account status), reason (advising reason), pendingType (pending-request type)    (req 8)
 *   - status "none" = no workflow status yet (e.g. a normal student who has no schedule group yet)
 * Values inside one filter = OR, different filters = AND, no filters = every student (req 6).
 * Returns { items, total, page, limit }.
 */
export const listStudents = asyncHandler(async (req, res) => {
  const q = req.query;
  const { page, limit, skip } = paging(q);
  const filter = { ...STUDENT, ...studentSearch(q.search) };

  const inFilter = (param, field, map = (v) => v) => {
    const values = toArray(q[param]);
    if (values) filter[field] = { $in: values.map(map) };
  };
  inFilter('type', 'student.studentType');
  inFilter('major', 'student.major');
  inFilter('semester', 'student.currentSemester', Number);
  inFilter('standing', 'student.academicStanding');
  inFilter('status', 'student.workflow.status', (v) => (v === 'none' ? null : v));
  inFilter('blockingStep', 'student.workflow.blockingStep', (v) => (v === 'none' ? null : v));
  inFilter('active', 'isActive', (v) => v === 'true');
  inFilter('reason', 'student.advisingReasons');
  inFilter('pendingType', 'student.workflow.pendingRequestTypes');

  const advisorValues = toArray(q.advisor);
  if (advisorValues) {
    const ids = advisorValues.map((v) => {
      if (v === 'none') return null;
      if (!mongoose.isValidObjectId(v)) throw new ApiError(400, `Invalid advisor filter: ${v}`);
      return new mongoose.Types.ObjectId(v);
    });
    filter['student.assignedAdvisor'] = { $in: ids };
    // "Unassigned" only makes sense for advising students (normal students never have an advisor).
    if (advisorValues.includes('none') && !filter['student.studentType']) filter['student.studentType'] = STUDENT_TYPES.ADVISING;
  }

  const [students, total] = await Promise.all([
    User.find(filter).populate('student.assignedAdvisor', STUDENT_ADVISOR_FIELDS).sort({ fullName: 1 }).skip(skip).limit(limit),
    User.countDocuments(filter),
  ]);
  res.json({ items: students.map(studentView), total, page, limit });
});

// ---------------------------------------------------------------- GET /api/students/filter-options   (req 8)

/**
 * Values for the filter chips that come from the data instead of a fixed list:
 *   { advisors: [{ _id, fullName }], blockingSteps: ['Advisor must create the draft schedule', ...], semesters: [5, 7, ...] }
 * Advisors = everyone in the advising system plus anyone still assigned to a student.
 */
export const filterOptions = asyncHandler(async (_req, res) => {
  const [blockingSteps, semesters, assignedIds] = await Promise.all([
    User.distinct('student.workflow.blockingStep', STUDENT),
    User.distinct('student.currentSemester', STUDENT),
    User.distinct('student.assignedAdvisor', STUDENT),
  ]);
  const advisors = await User.find(
    { role: ROLES.ADVISOR, $or: [{ 'advisor.inAdvisingSystem': true }, { _id: { $in: assignedIds.filter(Boolean) } }] },
    'fullName'
  ).sort({ fullName: 1 });

  res.json({
    advisors: advisors.map((a) => ({ _id: a._id, fullName: a.fullName })),
    blockingSteps: blockingSteps.filter(Boolean).sort(),
    semesters: semesters.filter((n) => n != null).sort((a, b) => a - b),
  });
});

// ---------------------------------------------------------------- GET /api/students/:id   (req 9)

/**
 *   GET /api/students/<studentUserId>
 * Returns { student, advisorHistory } (advisorHistory is empty for normal students; newest first otherwise).
 */
export const getStudent = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(400, 'Invalid student id');
  const student = await User.findOne({ _id: req.params.id, ...STUDENT }).populate('student.assignedAdvisor', STUDENT_ADVISOR_FIELDS);
  if (!student) throw new ApiError(404, 'Student not found');

  const advisorHistory = student.student.studentType === STUDENT_TYPES.ADVISING ? await advisorHistoryOf(student._id) : [];
  res.json({ student: studentView(student), advisorHistory });
});
