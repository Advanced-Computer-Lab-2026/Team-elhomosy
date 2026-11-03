import mongoose from 'mongoose';
import { User, Course, SlotChangeRequest } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { escapeRegex, paging, studentSearch, toArray } from '../utils/query.js';
import { ROLES, STUDENT_TYPES } from '../constants/enums.js';
import { SLOT_CHANGE_STATUS_VALUES } from '../models/SlotChangeRequest.js';

/**
 * MODULE 5: reviewing advising students' slot-change requests (reqs 43-46; approve / reject are reqs 47-48).
 * The requests themselves are Module 7's (model SlotChangeRequest, created by students in reqs 40-42).
 *
 * Who sees what (req 43, decision D11):
 *   - an Advisor sees the requests of the students CURRENTLY assigned to them (a reassigned student's older requests
 *     move to the new advisor, like the rest of the student's data, req 14)
 *   - the Coordinator sees every advising student's requests
 * The Advisor column and the Advisor filter use the same rule: the student's current advisor.
 * Only the Module 5 owner edits this file.
 */

const STUDENT_FIELDS = 'fullName email student.studentId student.major student.currentSemester student.assignedAdvisor student.workflow';

/** The students an advisor may see requests for: their current advising students. */
async function myStudentIds(advisorId) {
  return User.distinct('_id', { role: ROLES.STUDENT, 'student.studentType': STUDENT_TYPES.ADVISING, 'student.assignedAdvisor': advisorId });
}

/** "CSEN701" or "csen 701" -> matches "CSEN 701" (spaces in course codes are optional when searching). */
const codeRegex = (text) =>
  new RegExp(
    text
      .replace(/\s+/g, '')
      .split('')
      .map(escapeRegex) // escape each character on its own, so "c++" or "(" can never break the pattern
      .join('\\s*'),
    'i'
  );

/** One group of an offering as the pages show it (null when the group no longer exists). */
function groupView(offering, groupId) {
  if (!offering || !groupId) return null;
  const g = offering.groups?.find((x) => String(x._id) === String(groupId));
  if (!g) return { _id: groupId, missing: true };
  return {
    _id: g._id,
    type: g.type,
    groupNumber: g.groupNumber,
    sessions: (g.sessions ?? []).map((s) => ({ day: s.day, startTime: s.startTime, endTime: s.endTime, room: s.room })),
    maxCapacity: g.maxCapacity,
    assignedCount: g.assignedCount,
  };
}

const person = (p) => (p ? { _id: p._id, fullName: p.fullName, email: p.email, ...(p.role && { role: p.role }) } : null);

/** One request as the list and details pages need it. `advisors` maps advisor id -> advisor (the CURRENT advisor). */
function requestView(r, advisors, { details = false } = {}) {
  const s = r.student;
  const currentAdvisor = s?.student?.assignedAdvisor ? advisors.get(String(s.student.assignedAdvisor)) ?? null : null;
  const view = {
    _id: r._id,
    status: r.status,
    slotType: r.slotType,
    createdAt: r.createdAt,
    reviewedAt: r.reviewedAt,
    withdrawnAt: r.withdrawnAt,
    student: s
      ? {
          _id: s._id,
          fullName: s.fullName,
          email: s.email,
          studentId: s.student?.studentId,
          major: s.student?.major,
          currentSemester: s.student?.currentSemester,
        }
      : null,
    advisor: person(currentAdvisor),
    course: r.course ? { _id: r.course._id, code: r.course.code, name: r.course.name, creditHours: r.course.creditHours } : null,
    currentGroup: groupView(r.offering, r.currentGroup),
    note: r.note ?? '',
  };
  if (!details) return view;
  return {
    ...view,
    replacementGroup: groupView(r.offering, r.replacementGroup),
    responseNote: r.responseNote ?? '',
    reviewedBy: person(r.reviewedBy),
    advisorAtSubmission: person(r.advisor),
    term: r.term ? { _id: r.term._id, name: `${r.term.season} ${r.term.academicYear}` } : null,
    instructors: r.offering?.instructors ?? [],
    schedule: r.schedule ? { _id: r.schedule._id, status: r.schedule.status } : null,
    studentWorkflow: s?.student?.workflow ? { status: s.student.workflow.status ?? null, blockingStep: s.student.workflow.blockingStep ?? null } : null,
  };
}

/** Current advisors of the given requests' students, as a Map id -> advisor. */
async function advisorsOf(requests) {
  const ids = [...new Set(requests.map((r) => r.student?.student?.assignedAdvisor).filter(Boolean).map(String))];
  const advisors = await User.find({ _id: { $in: ids } }, 'fullName email').lean();
  return new Map(advisors.map((a) => [String(a._id), a]));
}

/** Parses ?from= / ?to= (ISO timestamps from the browser, already start / end of the local day). */
function dateBound(value, name) {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw new ApiError(400, `Invalid ${name} date`);
  return d;
}

// ---------------------------------------------------------------- GET /api/advisors/slot-change-requests   (reqs 43, 44, 45)

/**
 *   GET /api/advisors/slot-change-requests?search=&status=pending,approved&advisor=<id>,none&course=<courseId>&from=&to=&page=&limit=
 *   - search   student ID, student name or course code (req 44); "csen701" also finds "CSEN 701"
 *   - status   pending | approved | rejected | withdrawn                     (req 45)
 *   - advisor  the student's CURRENT advisor ids, or "none" (Coordinator)     (req 45)
 *   - course   course ids                                                     (req 45)
 *   - from/to  submission date range (ISO timestamps, inclusive)              (req 45)
 * Advisors only ever get their own students' requests (req 43). Newest first. Returns { items, total, page, limit }.
 */
export const listSlotChangeRequests = asyncHandler(async (req, res) => {
  const q = req.query;
  const { page, limit, skip } = paging(q);
  const and = [];

  // Req 43: an advisor is limited to their current advising students.
  if (req.user.role === ROLES.ADVISOR) and.push({ student: { $in: await myStudentIds(req.user._id) } });

  const search = String(q.search ?? '').trim();
  if (search) {
    const [studentIds, courseIds] = await Promise.all([
      User.distinct('_id', { role: ROLES.STUDENT, ...studentSearch(search) }),
      Course.distinct('_id', { code: codeRegex(search) }),
    ]);
    and.push({ $or: [{ student: { $in: studentIds } }, { course: { $in: courseIds } }] });
  }

  const statuses = toArray(q.status);
  if (statuses) {
    const bad = statuses.filter((s) => !SLOT_CHANGE_STATUS_VALUES.includes(s));
    if (bad.length) throw new ApiError(400, `Unknown status: ${bad.join(', ')}`);
    and.push({ status: { $in: statuses } });
  }

  const advisorValues = toArray(q.advisor);
  if (advisorValues) {
    const ids = advisorValues.map((v) => {
      if (v === 'none') return null;
      if (!mongoose.isValidObjectId(v)) throw new ApiError(400, `Invalid advisor filter: ${v}`);
      return new mongoose.Types.ObjectId(v);
    });
    const students = await User.distinct('_id', { role: ROLES.STUDENT, 'student.assignedAdvisor': { $in: ids } });
    and.push({ student: { $in: students } });
  }

  const courses = toArray(q.course);
  if (courses) {
    if (courses.some((c) => !mongoose.isValidObjectId(c))) throw new ApiError(400, 'Invalid course filter');
    and.push({ course: { $in: courses } });
  }

  const from = dateBound(q.from, 'from');
  const to = dateBound(q.to, 'to');
  if (from || to) and.push({ createdAt: { ...(from && { $gte: from }), ...(to && { $lte: to }) } });

  const filter = and.length ? { $and: and } : {};
  const [rows, total] = await Promise.all([
    SlotChangeRequest.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('student', STUDENT_FIELDS)
      .populate('course', 'code name creditHours')
      .populate('offering', 'groups')
      .lean(),
    SlotChangeRequest.countDocuments(filter),
  ]);
  const advisors = await advisorsOf(rows);
  res.json({ items: rows.map((r) => requestView(r, advisors)), total, page, limit });
});

// ---------------------------------------------------------------- GET /api/advisors/slot-change-requests/filter-options   (req 45)

/**
 * Values for the filter chips, from the requests this user may see:
 *   { courses: [{ _id, code, name }], advisors: [{ _id, fullName }] }   (advisors: Coordinator only)
 */
export const slotChangeFilterOptions = asyncHandler(async (req, res) => {
  const isAdvisor = req.user.role === ROLES.ADVISOR;
  const scope = isAdvisor ? { student: { $in: await myStudentIds(req.user._id) } } : {};
  const courseIds = await SlotChangeRequest.distinct('course', scope);
  const courses = await Course.find({ _id: { $in: courseIds } }, 'code name').sort({ code: 1 }).lean();

  let advisors = [];
  if (!isAdvisor) {
    advisors = await User.find({ role: ROLES.ADVISOR, $or: [{ 'advisor.inAdvisingSystem': true }, { _id: { $in: await User.distinct('student.assignedAdvisor', { role: ROLES.STUDENT }) } }] }, 'fullName')
      .sort({ fullName: 1 })
      .lean();
  }
  res.json({ courses, advisors: advisors.map((a) => ({ _id: a._id, fullName: a.fullName })) });
});

// ---------------------------------------------------------------- GET /api/advisors/slot-change-requests/:id   (req 46)

/**
 * One request's details: student, course, the current slot (days, times, rooms, seats), the student's note, and
 * the answer once reviewed (replacement slot, response note, who reviewed it and when) or when it was withdrawn.
 * An Advisor may only open their own students' requests (404 otherwise, so nothing leaks).
 */
export const getSlotChangeRequest = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(400, 'Invalid request id');
  const r = await SlotChangeRequest.findById(req.params.id)
    .populate('student', STUDENT_FIELDS)
    .populate('course', 'code name creditHours')
    .populate('offering', 'groups instructors')
    .populate('term', 'season academicYear')
    .populate('schedule', 'status')
    .populate('advisor', 'fullName email')
    .populate('reviewedBy', 'fullName email role')
    .lean();
  if (!r) throw new ApiError(404, 'Slot-change request not found');

  if (req.user.role === ROLES.ADVISOR && String(r.student?.student?.assignedAdvisor) !== String(req.user._id)) {
    throw new ApiError(404, 'Slot-change request not found');
  }

  const advisors = await advisorsOf([r]);
  res.json({ request: requestView(r, advisors, { details: true }) });
});
