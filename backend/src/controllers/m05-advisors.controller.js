import mongoose from 'mongoose';
import { User, AdvisorAssignment, AdvisorMembershipLog } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { escapeRegex, paging, studentSearch, toArray } from '../utils/query.js';
import { sendEmail } from '../utils/email.js';
import { createNotification } from '../utils/notify.js';
import { ROLES, STUDENT_TYPES, EMAIL_DOMAINS } from '../constants/enums.js';

/**
 * MODULE 5: Advisor Management.
 * Advisors are never deleted: "in the advising system" is the flag User.advisor.inAdvisingSystem,
 * so everything that points to an advisor (activity history, assignment history) stays valid (req 12).
 * Only the Module 5 owner edits this file.
 */

// Workflow blocking steps of an advising student before / after getting an advisor (the base seed uses the same text).
const NEEDS_ADVISOR = 'Coordinator must assign an advisor';
const NEEDS_DRAFT = 'Advisor must create the draft schedule';

// ---------------------------------------------------------------- small helpers

/**
 * Finds the advisor account behind a GUC email, or throws a clear error. "Valid email" (req 11) means:
 * a staff address, an existing user with role advisor, and an active account.
 */
async function findAdvisorByEmail(rawEmail) {
  const email = String(rawEmail ?? '').trim().toLowerCase();
  if (!email) throw new ApiError(400, "Enter the advisor's GUC email");
  if (!email.endsWith(EMAIL_DOMAINS.STAFF)) throw new ApiError(400, `Advisor emails end with ${EMAIL_DOMAINS.STAFF}`);

  const advisor = await User.findOne({ email, role: ROLES.ADVISOR });
  if (!advisor) throw new ApiError(404, 'No advisor account uses this GUC email');
  if (!advisor.isActive) throw new ApiError(400, `${advisor.fullName}'s account is deactivated`);
  return advisor;
}

/** Req 13 is Module 2's requirement, but it is triggered here. A failed email must never undo the add/remove. */
async function notifyByEmail(advisor, added) {
  const subject = added ? 'You were added to the GUC advising system' : 'You were removed from the GUC advising system';
  const text = added
    ? `Dear ${advisor.fullName},\n\nYou have been added to the advising system. You can now view advising students and their advising details.\n\nGUC Scheduling`
    : `Dear ${advisor.fullName},\n\nYou have been removed from the advising system. Your previous actions remain in the schedule activity history.\n\nGUC Scheduling`;
  try {
    await sendEmail({ to: advisor.email, subject, text });
  } catch (err) {
    console.error(`Advisor ${added ? 'added' : 'removed'} email to ${advisor.email} failed:`, err.message);
  }
}

/** The fields the frontend needs about an advisor (never the whole user document). */
const advisorView = (a, assignedCount) => ({
  _id: a._id,
  fullName: a.fullName,
  email: a.email,
  inAdvisingSystem: Boolean(a.advisor?.inAdvisingSystem),
  addedAt: a.advisor?.addedAt ?? null,
  removedAt: a.advisor?.removedAt ?? null,
  ...(assignedCount !== undefined && { assignedCount }),
});

// ---------------------------------------------------------------- GET /api/advisors

/**
 * Advisors for the Advisors page and for the "Advisor" filter chip (req 52).
 *   GET /api/advisors?inSystem=true|false&search=mansour&page=1&limit=20
 *   - inSystem  optional. Without it you get every advisor account.
 *   - search    optional. Matches the full name or the GUC email.
 * Returns { items, total, page, limit }. Each item has assignedCount = how many advising students it has now.
 */
export const listAdvisors = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paging(req.query);

  const filter = { role: ROLES.ADVISOR };
  if (req.query.inSystem === 'true') filter['advisor.inAdvisingSystem'] = true;
  if (req.query.inSystem === 'false') filter['advisor.inAdvisingSystem'] = { $ne: true };
  const search = String(req.query.search ?? '').trim();
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ fullName: rx }, { email: rx }];
  }

  const [advisors, total] = await Promise.all([
    User.find(filter).sort({ fullName: 1 }).skip(skip).limit(limit),
    User.countDocuments(filter),
  ]);

  // One query for all the counts on this page, instead of one query per advisor.
  const counts = await User.aggregate([
    { $match: { 'student.assignedAdvisor': { $in: advisors.map((a) => a._id) } } },
    { $group: { _id: '$student.assignedAdvisor', n: { $sum: 1 } } },
  ]);
  const countOf = Object.fromEntries(counts.map((c) => [String(c._id), c.n]));

  res.json({ items: advisors.map((a) => advisorView(a, countOf[String(a._id)] ?? 0)), total, page, limit });
});

// ---------------------------------------------------------------- GET /api/advisors/lookup   (req 11)

/**
 * Called while the coordinator types the email, so the page can show the advisor's full name BEFORE adding (req 11).
 *   GET /api/advisors/lookup?email=laila.samir@guc.edu.eg
 * 200 { advisor } · 400 not a staff email / deactivated · 404 no advisor account · 409 already in the system
 */
export const lookupAdvisor = asyncHandler(async (req, res) => {
  const advisor = await findAdvisorByEmail(req.query.email);
  if (advisor.advisor?.inAdvisingSystem) {
    throw new ApiError(409, `${advisor.fullName} is already in the advising system`);
  }
  res.json({ advisor: advisorView(advisor) });
});

// ---------------------------------------------------------------- POST /api/advisors   (req 11, triggers req 13)

/**
 *   POST /api/advisors   { email }
 * Same checks as the lookup, then: flag on, log row, email (req 13). 201 { advisor }
 */
export const addAdvisor = asyncHandler(async (req, res) => {
  const advisor = await findAdvisorByEmail(req.body?.email);
  if (advisor.advisor?.inAdvisingSystem) {
    throw new ApiError(409, `${advisor.fullName} is already in the advising system`);
  }

  if (!advisor.advisor) advisor.advisor = {};
  advisor.advisor.inAdvisingSystem = true;
  advisor.advisor.addedAt = new Date();
  advisor.advisor.removedAt = null;
  await advisor.save();

  await AdvisorMembershipLog.create({ advisor: advisor._id, action: 'added', performedBy: req.user._id });
  await notifyByEmail(advisor, true);

  res.status(201).json({ advisor: advisorView(advisor, 0) });
});

// ---------------------------------------------------------------- DELETE /api/advisors/:email   (req 12, triggers req 13)

/**
 *   DELETE /api/advisors/ahmed.mansour@guc.edu.eg
 * The advisor account is NOT deleted (req 12: their past actions stay in the history). We switch the flag off,
 * then unassign their students (decision D2): each student gets an 'unassigned' history row and goes back to
 * "Coordinator must assign an advisor". 200 { advisor, unassignedStudents }
 */
export const removeAdvisor = asyncHandler(async (req, res) => {
  const advisor = await findAdvisorByEmail(req.params.email);
  if (!advisor.advisor?.inAdvisingSystem) {
    throw new ApiError(409, `${advisor.fullName} is not in the advising system`);
  }

  advisor.advisor.inAdvisingSystem = false;
  advisor.advisor.removedAt = new Date();
  await advisor.save();

  const studentFilter = {
    role: ROLES.STUDENT,
    'student.studentType': STUDENT_TYPES.ADVISING,
    'student.assignedAdvisor': advisor._id,
  };
  const students = await User.find(studentFilter, '_id');
  if (students.length) {
    await User.updateMany(studentFilter, {
      $set: {
        'student.assignedAdvisor': null,
        'student.workflow.blockingStep': NEEDS_ADVISOR,
        'student.workflow.updatedAt': new Date(),
      },
    });
    await AdvisorAssignment.insertMany(
      students.map((s) => ({
        student: s._id,
        advisor: null,
        previousAdvisor: advisor._id,
        action: 'unassigned',
        reason: 'Advisor removed from the advising system',
        performedBy: req.user._id,
      }))
    );
  }

  await AdvisorMembershipLog.create({ advisor: advisor._id, action: 'removed', performedBy: req.user._id });
  await notifyByEmail(advisor, false);

  res.json({ advisor: advisorView(advisor, 0), unassignedStudents: students.length });
});

// ---------------------------------------------------------------- PATCH /api/advisors/students/:id/advisor   (req 14)

/**
 *   PATCH /api/advisors/students/<studentUserId>/advisor   { advisorId, reason? }
 * Assigns (no advisor yet) or reassigns (had one) an advisor to an ADVISING student.
 * Req 14 rule "reassignment preserves the student's schedule, requests, plans and advisor history":
 *  - we only change student.assignedAdvisor (+ workflow timestamps); schedules/requests/plans live in other
 *    collections and are never touched;
 *  - every change ADDS an AdvisorAssignment row; old rows are never edited or deleted.
 * Also notifies the advisor in-app (this is req 119, Sprint 2, for free). 200 { student }
 */
export const assignAdvisor = asyncHandler(async (req, res) => {
  const { advisorId, reason } = req.body ?? {};
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(400, 'Invalid student id');
  if (!advisorId) throw new ApiError(400, 'Choose an advisor');
  if (!mongoose.isValidObjectId(advisorId)) throw new ApiError(400, 'Invalid advisor id');

  const student = await User.findOne({ _id: req.params.id, role: ROLES.STUDENT });
  if (!student) throw new ApiError(404, 'Student not found');
  if (student.student.studentType !== STUDENT_TYPES.ADVISING) {
    throw new ApiError(400, 'Only advising students have an advisor');
  }

  const advisor = await User.findOne({ _id: advisorId, role: ROLES.ADVISOR });
  if (!advisor) throw new ApiError(404, 'Advisor not found');
  if (!advisor.advisor?.inAdvisingSystem) {
    throw new ApiError(400, `${advisor.fullName} is not in the advising system. Add them first.`);
  }
  if (!advisor.isActive) throw new ApiError(400, `${advisor.fullName}'s account is deactivated`);

  const previous = student.student.assignedAdvisor;
  if (previous && previous.equals(advisor._id)) {
    throw new ApiError(409, `${advisor.fullName} is already ${student.fullName}'s advisor`);
  }

  student.student.assignedAdvisor = advisor._id;
  if (student.student.workflow.blockingStep === NEEDS_ADVISOR) student.student.workflow.blockingStep = NEEDS_DRAFT;
  student.student.workflow.updatedAt = new Date();
  await student.save();

  await AdvisorAssignment.create({
    student: student._id,
    advisor: advisor._id,
    previousAdvisor: previous ?? null,
    action: previous ? 'reassigned' : 'assigned',
    reason: reason ? String(reason).trim() : undefined,
    performedBy: req.user._id,
  });

  try {
    await createNotification({
      userId: advisor._id,
      title: 'New advising student',
      message: `${student.fullName} (${student.student.studentId}) was assigned to you.`,
      type: 'advisor_assigned',
      link: `/advising-students/${student._id}`,
    });
  } catch (err) {
    console.error('Advisor assignment notification failed:', err.message); // never undo the assignment
  }

  await student.populate('student.assignedAdvisor', 'fullName email');
  res.json({ student });
});

// ---------------------------------------------------------------- advising students (reqs 50-53)

const ADVISING_STUDENT = { role: ROLES.STUDENT, 'student.studentType': STUDENT_TYPES.ADVISING };
const ADVISOR_FIELDS = 'fullName email advisor.inAdvisingSystem';

/** One advising student as the list and details pages need it (assignedAdvisor must be populated). */
const advisingStudentView = (u) => {
  const s = u.student;
  const advisor = s.assignedAdvisor;
  return {
    _id: u._id,
    fullName: u.fullName,
    email: u.email,
    isActive: u.isActive,
    studentId: s.studentId,
    faculty: s.faculty,
    major: s.major,
    currentSemester: s.currentSemester,
    studyGroup: s.studyGroup,
    gpa: s.gpa ?? null,
    academicStanding: s.academicStanding,
    completedHours: s.completedHours,
    enrollmentStatus: s.enrollmentStatus,
    advisingReasons: s.advisingReasons ?? [],
    advisor: advisor
      ? { _id: advisor._id, fullName: advisor.fullName, email: advisor.email, inAdvisingSystem: Boolean(advisor.advisor?.inAdvisingSystem) }
      : null,
    workflow: {
      status: s.workflow?.status ?? null,
      blockingStep: s.workflow?.blockingStep ?? null,
      pendingRequestTypes: s.workflow?.pendingRequestTypes ?? [],
      updatedAt: s.workflow?.updatedAt ?? null,
    },
  };
};

// ---------------------------------------------------------------- GET /api/advisors/students   (reqs 50, 51, 52)

/**
 * ALL advising students, including other advisors' students (req 50).
 *   GET /api/advisors/students?search=&advisor=me,<advisorId>,none&major=CS,DMET&reason=&status=&pendingType=&page=1&limit=20
 *   - search       student ID, full name or GUC email (req 51), case-insensitive
 *   - advisor      "me" = the logged-in advisor ("My assigned students"), "none" = unassigned, or advisor ids
 *   - major, reason (advising reason), status (workflow status), pendingType (pending-request type)   (req 52)
 * Values inside one filter = OR, different filters = AND, no filters = everyone. Returns { items, total, page, limit }.
 */
export const listAdvisingStudents = asyncHandler(async (req, res) => {
  const q = req.query;
  const { page, limit, skip } = paging(q);
  const filter = { ...ADVISING_STUDENT, ...studentSearch(q.search) };

  const advisorValues = toArray(q.advisor);
  if (advisorValues) {
    const ids = advisorValues.map((v) => {
      if (v === 'me') return req.user._id;
      if (v === 'none') return null;
      if (!mongoose.isValidObjectId(v)) throw new ApiError(400, `Invalid advisor filter: ${v}`);
      return new mongoose.Types.ObjectId(v);
    });
    filter['student.assignedAdvisor'] = { $in: ids };
  }
  const inFilter = (param, field) => {
    const values = toArray(q[param]);
    if (values) filter[field] = { $in: values };
  };
  inFilter('major', 'student.major');
  inFilter('reason', 'student.advisingReasons');
  inFilter('status', 'student.workflow.status');
  inFilter('pendingType', 'student.workflow.pendingRequestTypes');

  const [students, total] = await Promise.all([
    User.find(filter).populate('student.assignedAdvisor', ADVISOR_FIELDS).sort({ fullName: 1 }).skip(skip).limit(limit),
    User.countDocuments(filter),
  ]);
  res.json({ items: students.map(advisingStudentView), total, page, limit });
});

// ---------------------------------------------------------------- GET /api/advisors/students/:id   (req 53)

/**
 * One advising student's advising details. ANY advisor may open ANY advising student (req 53).
 *   GET /api/advisors/students/<studentUserId>
 * Returns { student, advisorHistory } where advisorHistory is newest first (req 14's preserved history).
 */
export const getAdvisingStudent = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(400, 'Invalid student id');
  const student = await User.findOne({ _id: req.params.id, ...ADVISING_STUDENT }).populate('student.assignedAdvisor', ADVISOR_FIELDS);
  if (!student) throw new ApiError(404, 'Advising student not found');

  const rows = await AdvisorAssignment.find({ student: student._id })
    .sort({ createdAt: -1 })
    .populate('advisor previousAdvisor', 'fullName email')
    .populate('performedBy', 'fullName email role');

  const person = (p) => (p ? { _id: p._id, fullName: p.fullName, email: p.email, ...(p.role && { role: p.role }) } : null);
  const advisorHistory = rows.map((r) => ({
    _id: r._id,
    action: r.action,
    advisor: person(r.advisor),
    previousAdvisor: person(r.previousAdvisor),
    performedBy: person(r.performedBy),
    reason: r.reason ?? null,
    createdAt: r.createdAt,
  }));

  res.json({ student: advisingStudentView(student), advisorHistory });
});
