import mongoose from 'mongoose';
import { User, Term, ProbationWarning, PROBATION_WARNING_STATUSES } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { paging, studentSearch, toArray } from '../utils/query.js';
import { ROLES } from '../constants/enums.js';
import { dueStudentFilter, isDue, sendDueProbationWarnings, sendProbationWarningTo } from '../services/probationWarnings.js';

/**
 * MODULE 2, req 118: warning email after two consecutive probation semesters.
 * The emails go out automatically (services/probationWarnings.js). These routes let staff see who was warned,
 * and let the Coordinator run the check now or send a student's warning again. Only the Module 2 owner edits this file.
 */

// 'due' = 2+ consecutive probation semesters and no warning sent this term yet; 'not_due' = only 1 so far.
export const WARNING_FILTERS = ['sent', 'due', 'not_due'];

/** Advising students on probation (the page lists them all, due or not). */
function onProbationFilter() {
  const filter = dueStudentFilter();
  delete filter['student.consecutiveProbationSemesters'];
  return filter;
}

function warningView(student, warning) {
  const due = isDue(student);
  let status = due ? 'due' : 'not_due';
  if (warning?.status === PROBATION_WARNING_STATUSES.SENT) status = 'sent';
  else if (due && warning?.status === PROBATION_WARNING_STATUSES.FAILED) status = 'failed';
  return {
    status,
    sentAt: warning?.sentAt ?? null,
    sendCount: warning?.sendCount ?? 0,
    emailedTo: warning?.emailedTo ?? null,
    error: status === 'failed' ? warning.error : null,
  };
}

function itemView(student, warning) {
  const s = student.student;
  return {
    _id: student._id,
    fullName: student.fullName,
    email: student.email,
    studentId: s.studentId,
    major: s.major,
    currentSemester: s.currentSemester,
    gpa: s.gpa,
    consecutiveProbationSemesters: s.consecutiveProbationSemesters ?? 0,
    assignedAdvisor: s.assignedAdvisor ? { fullName: s.assignedAdvisor.fullName, email: s.assignedAdvisor.email } : null,
    warning: warningView(student, warning),
  };
}

// ---------------------------------------------------------------- GET /api/notifications/probation-warnings

/**
 *   GET /api/notifications/probation-warnings?search=&warning=sent,due,not_due&page=&limit=
 * Advising students on probation and whether this term's warning email was sent.
 * 200 { items, total, page, limit, term, summary: { sent, due, notDue } }
 */
export const listProbationWarnings = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paging(req.query);
  const term = await Term.findOne({ isCurrent: true });
  const sentIds = term
    ? await ProbationWarning.distinct('student', { term: term._id, status: PROBATION_WARNING_STATUSES.SENT })
    : [];

  const base = onProbationFilter();
  const conditions = {
    sent: { _id: { $in: sentIds } },
    due: { 'student.consecutiveProbationSemesters': { $gte: 2 }, _id: { $nin: sentIds } },
    not_due: { _id: { $nin: sentIds }, 'student.consecutiveProbationSemesters': { $lt: 2 } },
  };
  const wanted = (toArray(req.query.warning) ?? []).filter((w) => WARNING_FILTERS.includes(w));

  const and = [base];
  const search = studentSearch(req.query.search);
  if (search.$or) and.push(search);
  if (wanted.length) and.push({ $or: wanted.map((w) => conditions[w]) });
  const filter = { $and: and };

  const [students, total, sent, due, notDue] = await Promise.all([
    User.find(filter)
      .populate('student.assignedAdvisor', 'fullName email')
      .sort({ 'student.consecutiveProbationSemesters': -1, fullName: 1 })
      .skip(skip)
      .limit(limit),
    User.countDocuments(filter),
    User.countDocuments({ $and: [base, conditions.sent] }),
    User.countDocuments({ $and: [base, conditions.due] }),
    User.countDocuments({ $and: [base, conditions.not_due] }),
  ]);

  const warnings = term
    ? await ProbationWarning.find({ term: term._id, student: { $in: students.map((s) => s._id) } })
    : [];
  const byStudent = new Map(warnings.map((w) => [String(w.student), w]));

  res.json({
    items: students.map((s) => itemView(s, byStudent.get(String(s._id)))),
    total,
    page,
    limit,
    term: term?.name ?? null,
    summary: { sent, due, notDue },
  });
});

// ---------------------------------------------------------------- POST /api/notifications/probation-warnings/run

/** Coordinator: send every warning that is due now (the server also does this automatically).  200 { term, sent, failed, alreadySent } */
export const runProbationWarnings = asyncHandler(async (req, res) => {
  const result = await sendDueProbationWarnings();
  if (result.skipped) throw new ApiError(409, 'There is no current term, so no warnings can be sent.');
  res.json(result);
});

// ---------------------------------------------------------------- POST /api/notifications/probation-warnings/:id/send

/** Coordinator: send (or send again) one due student's warning now.  200 { item } · 400 not due · 404 · 502 email failed */
export const sendProbationWarning = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(400, 'Invalid student id');
  const student = await User.findOne({ _id: req.params.id, role: ROLES.STUDENT }).populate('student.assignedAdvisor', 'fullName email');
  if (!student) throw new ApiError(404, 'Student not found');
  if (!isDue(student)) {
    throw new ApiError(400, 'Only active advising students on probation for two or more consecutive semesters receive this warning.');
  }

  const { ok, warning, error } = await sendProbationWarningTo(student, req.user._id);
  if (!ok) throw new ApiError(502, `The warning email could not be sent: ${error}`);
  res.json({ item: itemView(student, warning) });
});
