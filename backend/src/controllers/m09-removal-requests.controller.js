import mongoose from 'mongoose';
import { User, Course, Term, MandatoryRemovalRequest, StudentSchedule, SlotChangeRequest, SLOT_CHANGE_STATUSES } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { escapeRegex, paging, toArray } from '../utils/query.js';
import { ROLES } from '../constants/enums.js';
import { mandatoryStatus, SCHEDULE_STATUS } from '../services/m09-schedule-rules.js';
import { releaseSlot } from '../services/seats.js';
import { notifyMandatoryRemovalDecided } from '../services/notificationEvents.js';

/**
 * MODULE 9: the Coordinator's review of mandatory-course removal requests (reqs 65-68; approve / reject is req 69).
 * Advisors create the requests (model MandatoryRemovalRequest, owned by Hana Sakr). The Coordinator sees every
 * request of the CURRENT term, newest first. The Advisor shown is the one who submitted the request (request.advisor).
 * Only the Module 9 owner edits this file.
 */

const STUDENT_FIELDS = 'fullName student.studentId';

// Allowed filter values come from the model itself (no raw strings, no copy of the enum).
const STATUS_VALUES = MandatoryRemovalRequest.schema.path('status').enumValues;
const REASON_TYPE_VALUES = MandatoryRemovalRequest.schema.path('reasonType').enumValues;

/** ?status=a,b -> ['a','b'] after checking every value is allowed (400 otherwise); undefined when not filtering. */
function enumFilter(value, allowed, name) {
  const values = toArray(value);
  if (!values) return undefined;
  const bad = values.filter((v) => !allowed.includes(v));
  if (bad.length) throw new ApiError(400, `Unknown ${name}: ${bad.join(', ')}`);
  return values;
}

/** Parses ?from= / ?to= (ISO timestamps from the browser, already start / end of the local day). Same as Module 5. */
function dateBound(value, name) {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw new ApiError(400, `Invalid ${name} date`);
  return d;
}

/** The current term (or null). */
const currentTerm = () => Term.findOne({ isCurrent: true }, 'season academicYear').lean();

/** "Winter 2026/2027" (the Term virtual `name` is not available on .lean() documents). */
const termView = (t) => (t ? { _id: t._id, name: `${t.season} ${t.academicYear}` } : null);

/** Catalogue courses for the given codes, as a Map code -> course. */
async function coursesByCode(codes) {
  const courses = await Course.find({ code: { $in: [...new Set(codes)] } }, 'code name creditHours').lean();
  return new Map(courses.map((c) => [c.code, c]));
}

/**
 * "CSEN202" or "csen 202" -> matches "CSEN 202" (spaces in course codes are optional when searching).
 * Same idea as Module 5's slot-change search; each character is escaped on its own, so "(" or "c++" can't break it.
 */
const codeRegex = (text) =>
  new RegExp(
    text
      .replace(/\s+/g, '')
      .split('')
      .map(escapeRegex)
      .join('\\s*'),
    'i'
  );

/**
 * Req 66: one search box over student ID (also the student's name and GUC email), course code, Advisor name and Advisor GUC email
 * (case-insensitive, partial). Returns a Mongo condition, or null when the box is empty.
 */
async function searchCondition(rawSearch) {
  const search = String(rawSearch ?? '').trim();
  if (!search) return null;
  const rx = new RegExp(escapeRegex(search), 'i');
  const [studentIds, advisorIds] = await Promise.all([
    User.distinct('_id', { role: ROLES.STUDENT, $or: [{ 'student.studentId': rx }, { fullName: rx }, { email: rx }] }),
    User.distinct('_id', { role: ROLES.ADVISOR, $or: [{ fullName: rx }, { email: rx }] }),
  ]);
  return {
    $or: [{ student: { $in: studentIds } }, { courseCode: codeRegex(search) }, { advisor: { $in: advisorIds } }],
  };
}

/** One row of the list. */
function listItem(r, courses) {
  const course = courses.get(r.courseCode);
  return {
    _id: r._id,
    status: r.status,
    reasonType: r.reasonType,
    createdAt: r.createdAt,
    student: r.student ? { _id: r.student._id, fullName: r.student.fullName, studentId: r.student.student?.studentId } : null,
    course: { code: r.courseCode, name: course?.name ?? null },
    advisor: r.advisor ? { _id: r.advisor._id, fullName: r.advisor.fullName, email: r.advisor.email } : null,
  };
}

// ---------------------------------------------------------------- GET /api/schedules/removal-requests   (req 65)

/**
 *   GET /api/schedules/removal-requests?search=&advisor=<id>,<id>&status=Pending,Approved&reasonType=a,b&from=&to=&page=&limit=
 *   - search      student ID, name or GUC email, course code ("csen202" finds "CSEN 202"), Advisor name or GUC email   (req 66)
 *   - advisor     ids of the Advisors who submitted the requests                                      (req 67)
 *   - status      Pending | Approved | Rejected                                                       (req 67)
 *   - reasonType  wrong_designation_makeup | deferral_over_157_hours | deferral_restricted_pair | other
 *   - from/to     submission date range (ISO timestamps, inclusive)                                   (req 67)
 * Values inside one filter are OR, different filters and the search are AND.
 * Every request of the current term (Term.isCurrent), newest first.
 * 200 { items, total, page, limit, term: { _id, name } | null }   (no current term -> no items, term null)
 */
export const listRemovalRequests = asyncHandler(async (req, res) => {
  const q = req.query;
  const { page, limit, skip } = paging(q);

  // Validate every filter first, so a bad link answers 400 even when no term is current.
  const advisorValues = toArray(q.advisor);
  if (advisorValues?.some((v) => !mongoose.isValidObjectId(v))) throw new ApiError(400, 'Invalid advisor filter');
  const statuses = enumFilter(q.status, STATUS_VALUES, 'status');
  const reasonTypes = enumFilter(q.reasonType, REASON_TYPE_VALUES, 'reason type');
  const from = dateBound(q.from, 'from');
  const to = dateBound(q.to, 'to');

  const term = await currentTerm();
  if (!term) return res.json({ items: [], total: 0, page, limit, term: null });

  const and = [{ term: term._id }];
  const search = await searchCondition(q.search);
  if (search) and.push(search);
  if (advisorValues) and.push({ advisor: { $in: advisorValues.map((v) => new mongoose.Types.ObjectId(v)) } });
  // An Advisor follows the removal requests they made AND those of the students assigned to them now (a student may
  // have been reassigned since the request was made); only the Coordinator sees everyone's.
  if (req.user.role === ROLES.ADVISOR) {
    const mine = await User.distinct('_id', { role: ROLES.STUDENT, 'student.assignedAdvisor': req.user._id });
    and.push({ $or: [{ advisor: req.user._id }, { student: { $in: mine } }] });
  }
  if (statuses) and.push({ status: { $in: statuses } });
  if (reasonTypes) and.push({ reasonType: { $in: reasonTypes } });
  if (from || to) and.push({ createdAt: { ...(from && { $gte: from }), ...(to && { $lte: to }) } });

  const filter = { $and: and };
  const [rows, total] = await Promise.all([
    MandatoryRemovalRequest.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .populate('student', STUDENT_FIELDS)
      .populate('advisor', 'fullName email')
      .lean(),
    MandatoryRemovalRequest.countDocuments(filter),
  ]);
  const courses = await coursesByCode(rows.map((r) => r.courseCode));
  res.json({ items: rows.map((r) => listItem(r, courses)), total, page, limit, term: termView(term) });
});

// ---------------------------------------------------------------- GET /api/schedules/removal-requests/filter-options   (req 67)

/**
 * Options for the Advisor filter chip: the Advisors who submitted a request in the current term, by name.
 * 200 { advisors: [{ _id, fullName }] }
 */
export const removalRequestFilterOptions = asyncHandler(async (_req, res) => {
  const term = await currentTerm();
  if (!term) return res.json({ advisors: [] });
  const ids = await MandatoryRemovalRequest.distinct('advisor', { term: term._id });
  const advisors = await User.find({ _id: { $in: ids } }, 'fullName').sort({ fullName: 1 }).lean();
  res.json({ advisors: advisors.map((a) => ({ _id: a._id, fullName: a.fullName })) });
});

// "Why it's mandatory" (req 68) uses mandatoryStatus() from services/m09-schedule-rules.js (Module 10's rule).

// ---------------------------------------------------------------- GET /api/schedules/removal-requests/:id   (req 68)

/**
 * One request's details (any term). 400 invalid id, 404 not found.
 * 200 { request: { _id, status, reasonType, reason, createdAt, reviewedAt, coordinatorNotes, term, student, course,
 *                  advisor, reviewedBy, mandatory } }
 */
export const getRemovalRequest = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(400, 'Invalid request id');
  const request = await requestDetails(req.params.id);
  if (!request) throw new ApiError(404, 'Removal request not found');
  if (req.user.role === ROLES.ADVISOR && String(request.advisor?._id) !== String(req.user._id)) {
    const student = await User.findById(request.student?._id, 'student.assignedAdvisor').lean();
    if (String(student?.student?.assignedAdvisor) !== String(req.user._id)) {
      throw new ApiError(403, 'You can only open the removal requests you made or those of your own students');
    }
  }
  res.json({ request });
});

/** One request as the details page shows it (null when it doesn't exist). Used by reqs 68 and 69. */
async function requestDetails(id) {
  const r = await MandatoryRemovalRequest.findById(id)
    .populate('student', 'fullName email student.studentId student.major student.currentSemester student.completedHours')
    .populate('advisor', 'fullName email')
    .populate('reviewedBy', 'fullName role')
    .populate('term', 'season academicYear')
    .lean();
  if (!r) return null;

  const [course, mandatory] = await Promise.all([
    Course.findOne({ code: r.courseCode }, 'code name creditHours').lean(),
    r.student ? mandatoryStatus(r.student._id, r.courseCode) : null,
  ]);
  const s = r.student;
  return {
      _id: r._id,
      status: r.status,
      reasonType: r.reasonType,
      reason: r.reason,
      createdAt: r.createdAt,
      reviewedAt: r.reviewedAt,
      coordinatorNotes: r.coordinatorNotes ?? '',
      term: termView(r.term),
      student: s
        ? {
            _id: s._id,
            fullName: s.fullName,
            email: s.email,
            studentId: s.student?.studentId,
            major: s.student?.major,
            currentSemester: s.student?.currentSemester,
            completedHours: s.student?.completedHours,
          }
        : null,
      course: { code: r.courseCode, name: course?.name ?? null, creditHours: course?.creditHours ?? null },
      advisor: r.advisor ? { _id: r.advisor._id, fullName: r.advisor.fullName, email: r.advisor.email } : null,
      reviewedBy: r.reviewedBy ? { _id: r.reviewedBy._id, fullName: r.reviewedBy.fullName, role: r.reviewedBy.role } : null,
      mandatory,
  };
}

// ---------------------------------------------------------------- PATCH /api/schedules/removal-requests/:id/decision   (req 69)

const DECISIONS = STATUS_VALUES.filter((s) => s !== 'Pending'); // 'Approved' | 'Rejected' (from the model's enum)
const NOTE_MAX = 1000;
const GROUP_FIELDS = ['lectureGroup', 'tutorialGroup', 'labGroup'];

/**
 *   PATCH /api/schedules/removal-requests/:id/decision   { decision: 'Approved' | 'Rejected', note }
 * The Coordinator approves or rejects a PENDING request with a response note (stored as coordinatorNotes).
 *  - Rejected: the course stays mandatory; nothing else changes.
 *  - Approved: the course is no longer mandatory this term (Module 10's candidates and Module 9's validation skip it),
 *    and it is removed from the student's current-term advising schedule if that schedule is a draft or ready for
 *    review: its seats are given back (services/seats.js) in the same transaction. A processed schedule is not changed.
 *    Blocked (409) while a slot-change request for that course in that schedule is pending.
 * 400 bad id / decision / missing note · 404 not found · 409 already decided or a pending slot-change request.
 * 200 { request (same shape as req 68), scheduleChange: { removedFrom: 'draft' | 'ready_for_review', courseCode } | null }
 */
export const decideRemovalRequest = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(400, 'Invalid request id');
  const decision = req.body?.decision;
  if (!DECISIONS.includes(decision)) throw new ApiError(400, `The decision must be ${DECISIONS.join(' or ')}`);
  const note = String(req.body?.note ?? '').trim();
  if (!note) throw new ApiError(400, 'A response note is required');
  if (note.length > NOTE_MAX) throw new ApiError(400, `Keep the response note under ${NOTE_MAX} characters`);

  let scheduleChange = null;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      scheduleChange = null; // the transaction may be retried
      const r = await MandatoryRemovalRequest.findById(req.params.id).session(session);
      if (!r) throw new ApiError(404, 'Removal request not found');
      if (r.status !== 'Pending') throw new ApiError(409, `This request was already ${r.status.toLowerCase()}`);

      if (decision === 'Approved') scheduleChange = await removeFromSchedule(r, session);

      const updated = await MandatoryRemovalRequest.updateOne(
        { _id: r._id, status: 'Pending' },
        { $set: { status: decision, coordinatorNotes: note, reviewedBy: req.user._id, reviewedAt: new Date() } },
        { session }
      );
      if (updated.modifiedCount !== 1) throw new ApiError(409, 'This request was decided at the same moment. Reload the page');
    });
  } finally {
    await session.endSession();
  }
  // tell the Advisor who asked (Module 2's notification, req 69); a failure here never undoes the decision
  const decided = await MandatoryRemovalRequest.findById(req.params.id).lean();
  if (decided) await notifyMandatoryRemovalDecided(decided, req.user);
  res.json({ request: await requestDetails(req.params.id), scheduleChange });
});

/**
 * Req 69 approval: takes the course out of the student's current-term advising schedule when it is a draft or ready
 * for review, giving its seats back. Returns { removedFrom, courseCode } or null when there was nothing to remove.
 */
async function removeFromSchedule(request, session) {
  const term = await Term.findOne({ isCurrent: true }, '_id').session(session).lean();
  if (!term) return null;
  const schedule = await StudentSchedule.findOne({
    student: request.student,
    term: term._id,
    kind: 'advising',
    status: { $in: [SCHEDULE_STATUS.DRAFT, SCHEDULE_STATUS.READY] },
  }).session(session);
  if (!schedule) return null;

  const course = await Course.findOne({ code: request.courseCode }, '_id').session(session).lean();
  const entry = course && schedule.entries.find((e) => String(e.course) === String(course._id));
  if (!entry) return null;

  const pending = await SlotChangeRequest.exists({ schedule: schedule._id, course: course._id, status: SLOT_CHANGE_STATUSES.PENDING }).session(session);
  if (pending) throw new ApiError(409, 'Resolve the pending slot-change request for this course first');

  for (const field of GROUP_FIELDS) {
    if (entry[field]) await releaseSlot({ offeringId: entry.offering, groupId: entry[field], session });
  }
  const pulled = await StudentSchedule.updateOne(
    { _id: schedule._id, status: schedule.status, version: schedule.version },
    { $pull: { entries: { course: course._id } } },
    { session }
  );
  if (pulled.modifiedCount !== 1) throw new ApiError(409, "The student's schedule was changed at the same moment. Reload the page and try again");
  return { removedFrom: schedule.status, courseCode: request.courseCode };
}
