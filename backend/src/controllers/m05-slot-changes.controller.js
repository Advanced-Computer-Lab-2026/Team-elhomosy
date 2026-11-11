import mongoose from 'mongoose';
import { User, Course, CourseOffering, StudentSchedule, SlotChangeRequest } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { escapeRegex, paging, studentSearch, toArray } from '../utils/query.js';
import { ROLES, STUDENT_TYPES, SLOT_TYPES, NOTIFICATION_TYPES } from '../constants/enums.js';
import { sessionsOverlap } from '../services/offeringRules.js';
import { moveSlot } from '../services/seats.js';
import { syncSlotChangeWorkflow } from '../services/slotChangeWorkflow.js';
import { createNotification } from '../utils/notify.js';
import { SLOT_CHANGE_STATUS_VALUES } from '../models/SlotChangeRequest.js';

/**
 * MODULE 5: reviewing advising students' slot-change requests: list / search / filter / details (reqs 43-46),
 * compare alternatives (req 47) and approve / reject (req 48).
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

// ================================================================ reviewing a request (reqs 47, 48)

const TYPE = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };
const FIELD = { lecture: 'lectureGroup', tutorial: 'tutorialGroup', lab: 'labGroup' };
const sameId = (a, b) => a != null && b != null && String(a) === String(b);
const sessionText = (s) => `${s.day.slice(0, 3)} ${s.startTime}–${s.endTime}`;
const MAX_NOTE = 500;

/** A request this user may review (same scope as the details page: "not found" for another advisor's student). */
async function loadReviewable(id, user, session = null) {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid request id');
  const r = await SlotChangeRequest.findById(id)
    .populate('student', 'fullName student.assignedAdvisor')
    .populate('course', 'code name')
    .session(session);
  if (!r) throw new ApiError(404, 'Slot-change request not found');
  if (user.role === ROLES.ADVISOR && !sameId(r.student?.student?.assignedAdvisor, user._id)) {
    throw new ApiError(404, 'Slot-change request not found');
  }
  return r;
}

/**
 * Every class the student attends in this schedule EXCEPT the one group being replaced (this course's group of this
 * slot type). The course's other components stay in, so a new tutorial can't clash with the same course's lecture.
 * Each session carries what the week preview needs: { day, startTime, endTime, room, code, name, type, groupNumber }.
 */
async function sessionsExceptReplaced(schedule, request, session = null) {
  const offerings = await CourseOffering.find({ _id: { $in: schedule.entries.map((e) => e.offering) } })
    .populate('course', 'code name')
    .session(session)
    .lean();
  const byId = new Map(offerings.map((o) => [String(o._id), o]));
  const courseId = request.course?._id ?? request.course;
  const result = [];
  for (const e of schedule.entries) {
    const o = byId.get(String(e.offering));
    if (!o) continue;
    for (const type of SLOT_TYPES) {
      if (sameId(e.course, courseId) && type === request.slotType) continue; // the slot being replaced
      const g = o.groups.find((x) => sameId(x._id, e[FIELD[type]]));
      if (!g) continue;
      for (const s of g.sessions) {
        result.push({ day: s.day, startTime: s.startTime, endTime: s.endTime, room: s.room, code: o.course.code, name: o.course.name, type, groupNumber: g.groupNumber });
      }
    }
  }
  return result;
}

/** "Sun 10:00–11:30 clashes with CSEN 703 lecture 1" for every overlap of `group` with the student's other classes. */
const clashesOf = (group, others) =>
  group.sessions.flatMap((s) =>
    others.filter((t) => sessionsOverlap(s, t)).map((t) => `${sessionText(s)} clashes with ${t.code} ${t.type} ${t.groupNumber} (${sessionText(t)})`)
  );

// ---------------------------------------------------------------- GET /api/advisors/slot-change-requests/:id/alternatives   (req 47)

/**
 * Req 47: compare the student's current slot with the other groups of the same course and type: their days, times,
 * rooms, remaining seats and any timetable clash with the student's other classes. Full and clashing groups are still
 * listed, each with its reason, so the reviewer sees why they can't be chosen.
 *   200 { slotType, course, current, alternatives: [{ ...group, remainingSeats, full, clashes, canChoose }], weekSessions }
 * weekSessions = the student's other classes, for the week preview.
 */
export const getSlotChangeAlternatives = asyncHandler(async (req, res) => {
  const request = await loadReviewable(req.params.id, req.user);
  const [schedule, offering] = await Promise.all([
    StudentSchedule.findById(request.schedule).lean(),
    CourseOffering.findById(request.offering).lean(),
  ]);
  if (!schedule) throw new ApiError(404, "The student's schedule no longer exists");
  if (!offering) throw new ApiError(404, 'The course offering no longer exists');

  const others = await sessionsExceptReplaced(schedule, request);
  const alternatives = offering.groups
    .filter((g) => g.type === request.slotType && !sameId(g._id, request.currentGroup))
    .sort((a, b) => a.groupNumber - b.groupNumber)
    .map((g) => {
      const remainingSeats = Math.max(0, g.maxCapacity - g.assignedCount);
      const clashes = clashesOf(g, others);
      return { ...groupView(offering, g._id), remainingSeats, full: remainingSeats === 0, clashes, canChoose: remainingSeats > 0 && clashes.length === 0 };
    });

  res.json({
    slotType: request.slotType,
    course: { _id: request.course._id, code: request.course.code, name: request.course.name },
    current: groupView(offering, request.currentGroup),
    alternatives,
    weekSessions: others,
  });
});

// ---------------------------------------------------------------- POST /api/advisors/slot-change-requests/:id/decision   (req 48)

/**
 * Req 48: approve (choosing the exact replacement group) or reject a PENDING request, with an optional response note.
 *   body { decision: 'approve' | 'reject', replacementGroupId? (approve), responseNote? (max 500) }
 *
 * Everything happens in ONE transaction, so it either all happens or nothing does:
 *   1. approve: the schedule must still be Ready for Student Review and still hold the group the student asked about
 *   2. approve: the new group is re-checked (same course and type, not the current one, no clash with the student's
 *      other classes), the seat moves with moveSlot() (atomic: 409 when the group filled up meanwhile), schedule updated
 *   3. the request is claimed with "status is still pending" INSIDE the update, so two reviewers (or a withdrawal at the
 *      same moment) can never both win; if it lost, the whole transaction (seat move included) is undone
 * The schedule stays Ready for Student Review (it is processed later, req 81). Rejecting changes no seat or schedule.
 * Afterwards the student's workflow is re-synced (no pending request left -> back to Ready for Student Review) and the
 * student gets a SLOT_CHANGE_DECIDED notification. 200 { request }
 */
export const decideSlotChangeRequest = asyncHandler(async (req, res) => {
  const { decision, replacementGroupId } = req.body ?? {};
  const responseNote = String(req.body?.responseNote ?? '').trim();
  if (decision !== 'approve' && decision !== 'reject') throw new ApiError(400, 'decision must be "approve" or "reject"');
  if (responseNote.length > MAX_NOTE) throw new ApiError(400, `The response note can be at most ${MAX_NOTE} characters`);
  if (decision === 'approve' && !mongoose.isValidObjectId(replacementGroupId)) throw new ApiError(400, 'Choose the replacement group to approve');

  let decided;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const request = await loadReviewable(req.params.id, req.user, session);
      if (request.status !== 'pending') throw new ApiError(409, 'This request was already answered or withdrawn. Refresh the page');
      const set = { status: decision === 'approve' ? 'approved' : 'rejected', responseNote, reviewedBy: req.user._id, reviewedAt: new Date() };

      if (decision === 'approve') {
        const schedule = await StudentSchedule.findById(request.schedule).session(session);
        if (!schedule) throw new ApiError(404, "The student's schedule no longer exists");
        if (schedule.status !== 'ready_for_review') {
          throw new ApiError(409, 'The schedule is no longer Ready for Student Review, so this slot can no longer be changed');
        }
        const entry = schedule.entries.find((e) => sameId(e.course, request.course._id));
        const field = FIELD[request.slotType];
        if (!entry || !sameId(entry[field], request.currentGroup)) {
          throw new ApiError(409, "The student's schedule changed since this request was sent. Open the request again");
        }

        const offering = await CourseOffering.findById(request.offering).session(session).lean();
        const group = offering?.groups.find((g) => sameId(g._id, replacementGroupId));
        if (!group) throw new ApiError(400, `That group is not part of ${request.course.code}`);
        if (group.type !== request.slotType) throw new ApiError(400, `Choose a ${TYPE[request.slotType].toLowerCase()} group`);
        if (sameId(group._id, request.currentGroup)) throw new ApiError(400, 'Choose a different group from the current one');

        const clash = clashesOf(group, await sessionsExceptReplaced(schedule, request, session))[0];
        if (clash) throw new ApiError(409, `${request.course.code} ${TYPE[group.type].toLowerCase()} ${group.groupNumber}: ${clash}`);

        await moveSlot({ offeringId: offering._id, fromGroupId: request.currentGroup, toGroupId: group._id, session });
        entry[field] = group._id;
        await schedule.save({ session });
        set.replacementGroup = group._id;
      }

      decided = await SlotChangeRequest.findOneAndUpdate({ _id: request._id, status: 'pending' }, { $set: set }, { new: true, session, runValidators: true });
      if (!decided) throw new ApiError(409, 'This request was already answered or withdrawn. Refresh the page');
    });
  } finally {
    await session.endSession();
  }

  await syncSlotChangeWorkflow(decided.student);
  await notifyDecision(decided, req.user);

  const fresh = await SlotChangeRequest.findById(decided._id)
    .populate('student', STUDENT_FIELDS)
    .populate('course', 'code name creditHours')
    .populate('offering', 'groups instructors')
    .populate('term', 'season academicYear')
    .populate('schedule', 'status')
    .populate('advisor', 'fullName email')
    .populate('reviewedBy', 'fullName email role')
    .lean();
  res.json({ request: requestView(fresh, await advisorsOf([fresh]), { details: true }) });
});

/** Req 48 -> req 117: tell the student the outcome. A failed notification never undoes the decision. */
async function notifyDecision(request, reviewer) {
  try {
    const [course, offering] = await Promise.all([Course.findById(request.course, 'code').lean(), CourseOffering.findById(request.offering, 'groups').lean()]);
    const type = TYPE[request.slotType].toLowerCase();
    const approved = request.status === 'approved';
    const newGroup = offering?.groups.find((g) => sameId(g._id, request.replacementGroup));
    const when = newGroup ? newGroup.sessions.map((s) => `${s.day} ${s.startTime}-${s.endTime}, ${s.room}`).join('; ') : '';
    await createNotification({
      userId: request.student,
      type: NOTIFICATION_TYPES.SLOT_CHANGE_DECIDED,
      title: approved ? 'Slot-change request approved' : 'Slot-change request rejected',
      message: approved
        ? `Your ${course?.code} ${type} moved to group ${newGroup?.groupNumber}.`
        : `Your request to change your ${course?.code} ${type} was rejected.`,
      details: [
        approved
          ? `Your ${course?.code} ${type} is now group ${newGroup?.groupNumber}${when ? ` (${when})` : ''}. Your schedule has been updated.`
          : `Your ${course?.code} ${type} stays as it is.`,
        request.responseNote ? `Note from ${reviewer.fullName}: ${request.responseNote}` : null,
      ]
        .filter(Boolean)
        .join('\n\n'),
      sender: `${reviewer.fullName} (${reviewer.role === ROLES.COORDINATOR ? 'Coordinator' : 'Advisor'})`,
      link: '/schedule-changes',
    });
  } catch (err) {
    console.error('Slot-change decision notification failed:', err.message);
  }
}
