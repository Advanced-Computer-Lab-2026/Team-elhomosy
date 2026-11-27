import mongoose from 'mongoose';
import { User, Term, StudentSchedule, SlotChangeRequest, SLOT_CHANGE_STATUSES } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { paging, studentSearch, toArray } from '../utils/query.js';
import { MAJORS, ROLES, SLOT_TYPES, STUDENT_TYPES } from '../constants/enums.js';
import { SCHEDULE_STATUS, SCHEDULE_STATUS_VALUES, WORKFLOW, draftBlockingStep, validateSchedule, processBlockers } from '../services/m09-schedule-rules.js';
import { SCHEDULE_ACTIONS } from '../models/ScheduleActivity.js';
import { logActivity } from '../utils/activity.js';
import { linkedRequests, staffEntryInfo } from '../services/extraHoursEntries.js';
import { syncAdvisingWorkflow } from '../services/advisingWorkflow.js'; // derives the advising workflow status (req 6)
import { isDeadlinePassed, advisingState } from '../services/termDeadlines.js';
import { notifyScheduleReady, notifyScheduleProcessed, notifyScheduleReopened } from '../services/notificationEvents.js'; // Module 2, req 117

/**
 * MODULE 9: advising students' schedules for the current term, and their lifecycle (reqs 79-82).
 *   79  validation issues before processing          80  mark ready for student review
 *   81  process (blocked by pending requests)        82  reopen a processed schedule with a reason
 * Who: an Advisor works only on their CURRENT advising students (same rule as Module 7's draft code); the Coordinator
 * on everyone. The rules themselves live in services/m09-schedule-rules.js. Only the Module 9 owner edits this file.
 */

const FIELD = { lecture: 'lectureGroup', tutorial: 'tutorialGroup', lab: 'labGroup' };
const sameId = (a, b) => a != null && b != null && String(a) === String(b);
const isAdvisor = (user) => user.role === ROLES.ADVISOR;
const termView = (t) => (t ? { _id: t._id, name: `${t.season} ${t.academicYear}` } : null);
const currentTerm = () => Term.findOne({ isCurrent: true }, 'season academicYear advisingDeadline').lean();
const dayText = (d) => new Date(d).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
const reopenClosedMessage = (term) => `The advising deadline passed on ${dayText(term.advisingDeadline)}, so a processed schedule can no longer be reopened.`;

const STUDENT_FIELDS =
  'fullName email student.studentId student.major student.currentSemester student.academicStanding student.completedHours student.assignedAdvisor student.workflow';

/** The advising schedule, if this user may work on it: 404 when missing, 403 for another advisor's student. */
export async function loadSchedule(id, user, { session = null } = {}) {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(404, 'Schedule not found');
  const schedule = await StudentSchedule.findById(id).populate('student', STUDENT_FIELDS).populate('term', 'season academicYear advisingDeadline').session(session);
  if (!schedule || schedule.kind !== 'advising') throw new ApiError(404, 'Schedule not found');
  if (isAdvisor(user) && !sameId(schedule.student?.student?.assignedAdvisor, user._id)) {
    throw new ApiError(403, 'You can only work on the schedules of your own advising students');
  }
  return schedule;
}

// ---------------------------------------------------------------- GET /api/schedules/advising-schedules

/**
 *   GET /api/schedules/advising-schedules?search=&status=draft,ready_for_review,processed&advisor=<id>,none&major=CS,DMET&page=&limit=
 *   - search   student ID, full name or GUC email
 *   - status   the schedule's status
 *   - advisor  the student's CURRENT advisor ids, or "none" (Coordinator only; an Advisor only has their own students)
 *   - major    CS | DMET | UNDECLARED
 * The current term's advising schedules, most recently updated first.
 * 200 { items, total, page, limit, term: { _id, name } | null, advising: { deadline, level, daysLeft, daysOver },
 *       summary: { unfinished, advisors? } }   (summary: the viewer's schedules not processed yet; advisors = Coordinator only)
 */
export const listAdvisingSchedules = asyncHandler(async (req, res) => {
  const q = req.query;
  const { page, limit, skip } = paging(q);

  const statuses = toArray(q.status);
  if (statuses?.some((s) => !SCHEDULE_STATUS_VALUES.includes(s))) throw new ApiError(400, 'Unknown status filter');
  const majors = toArray(q.major);
  if (majors?.some((m) => !MAJORS.includes(m))) throw new ApiError(400, 'Unknown major filter');
  const advisorValues = isAdvisor(req.user) ? undefined : toArray(q.advisor);
  if (advisorValues?.some((v) => v !== 'none' && !mongoose.isValidObjectId(v))) throw new ApiError(400, 'Invalid advisor filter');

  const term = await currentTerm();
  if (!term) return res.json({ items: [], total: 0, page, limit, term: null, advising: null, summary: { unfinished: 0, advisors: 0 } });

  // The students in scope: advising students (an Advisor: only their own), matching the search / major / advisor.
  const studentFilter = { role: ROLES.STUDENT, 'student.studentType': STUDENT_TYPES.ADVISING, ...studentSearch(q.search) };
  if (isAdvisor(req.user)) studentFilter['student.assignedAdvisor'] = req.user._id;
  if (majors) studentFilter['student.major'] = { $in: majors };
  if (advisorValues) {
    studentFilter['student.assignedAdvisor'] = { $in: advisorValues.map((v) => (v === 'none' ? null : new mongoose.Types.ObjectId(v))) };
  }
  const studentIds = await User.distinct('_id', studentFilter);

  const filter = { term: term._id, kind: 'advising', student: { $in: studentIds } };
  if (statuses) filter.status = { $in: statuses };

  const [rows, total] = await Promise.all([
    StudentSchedule.find(filter)
      .sort({ updatedAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .populate({ path: 'student', select: STUDENT_FIELDS, populate: { path: 'student.assignedAdvisor', select: 'fullName' } })
      .populate('entries.course', 'creditHours')
      .lean(),
    StudentSchedule.countDocuments(filter),
  ]);

  const items = rows.map((r) => {
    const s = r.student;
    const advisor = s?.student?.assignedAdvisor;
    return {
      _id: r._id,
      status: r.status,
      version: r.version,
      updatedAt: r.updatedAt,
      processedAt: r.processedAt,
      student: s
        ? { _id: s._id, fullName: s.fullName, studentId: s.student?.studentId, major: s.student?.major, currentSemester: s.student?.currentSemester }
        : null,
      advisor: advisor ? { _id: advisor._id, fullName: advisor.fullName } : null,
      courseCount: r.entries.length,
      creditHours: r.entries.reduce((sum, e) => sum + (e.course?.creditHours ?? 0), 0),
      workflow: { status: s?.student?.workflow?.status ?? null, blockingStep: s?.student?.workflow?.blockingStep ?? null },
    };
  });

  // The viewer's open work, whatever the filters (an Advisor: their own students; the Coordinator: all advising students):
  // schedules that are not processed yet. A student with no draft has no schedule row, so the list does not show them and they are not counted.
  const scope = { role: ROLES.STUDENT, 'student.studentType': STUDENT_TYPES.ADVISING };
  if (isAdvisor(req.user)) scope['student.assignedAdvisor'] = req.user._id;
  const scopeIds = await User.distinct('_id', scope);
  const openStudents = await StudentSchedule.distinct('student', { term: term._id, kind: 'advising', status: { $ne: SCHEDULE_STATUS.PROCESSED }, student: { $in: scopeIds } });
  const summary = { unfinished: openStudents.length };
  if (!isAdvisor(req.user)) {
    const advisorIds = await User.distinct('student.assignedAdvisor', { _id: { $in: openStudents } });
    summary.advisors = advisorIds.filter(Boolean).length;
  }
  res.json({ items, total, page, limit, term: termView(term), advising: advisingState(term), summary });
});

// ---------------------------------------------------------------- GET /api/schedules/advising-schedules/filter-options

/** The Coordinator's Advisor chip: advisors of students with an advising schedule this term. 200 { advisors } */
export const advisingScheduleFilterOptions = asyncHandler(async (req, res) => {
  if (isAdvisor(req.user)) return res.json({ advisors: [] }); // an Advisor only sees their own students
  const term = await currentTerm();
  if (!term) return res.json({ advisors: [] });
  const studentIds = await StudentSchedule.distinct('student', { term: term._id, kind: 'advising' });
  const advisorIds = await User.distinct('student.assignedAdvisor', { _id: { $in: studentIds } });
  const advisors = await User.find({ _id: { $in: advisorIds.filter(Boolean) } }, 'fullName').sort({ fullName: 1 }).lean();
  res.json({ advisors: advisors.map((a) => ({ _id: a._id, fullName: a.fullName })) });
});

// ---------------------------------------------------------------- GET /api/schedules/advising-schedules/:id   (req 79)

/** The schedule as the details page shows it, with its validation (req 79) and what can be done next (80-82). */
export async function scheduleDetails(schedule, { session = null } = {}) {
  const student = schedule.student;
  const [validation, blockers, advisor] = await Promise.all([
    validateSchedule(schedule, student, { session }),
    processBlockers(schedule, { session }),
    student?.student?.assignedAdvisor ? User.findById(student.student.assignedAdvisor, 'fullName email').session(session).lean() : null,
  ]);

  const linked = await linkedRequests(schedule.entries, { session }); // extra-hours courses, marked for staff
  const entries = schedule.entries.map((e) => {
    const o = validation.offerings.get(String(e.offering?._id ?? e.offering));
    const slots = SLOT_TYPES.filter((t) => o?.groups.some((g) => g.type === t) || e[FIELD[t]]).map((type) => {
      const g = o?.groups.find((x) => sameId(x._id, e[FIELD[type]]));
      return {
        type,
        group: g
          ? {
              _id: g._id,
              groupNumber: g.groupNumber,
              sessions: (g.sessions ?? []).map((s) => ({ day: s.day, startTime: s.startTime, endTime: s.endTime, room: s.room })),
              maxCapacity: g.maxCapacity,
              assignedCount: g.assignedCount,
            }
          : null,
      };
    });
    return {
      course: o ? { _id: o.course._id, code: o.course.code, name: o.course.name, creditHours: o.course.creditHours } : { _id: e.course },
      offering: o ? { _id: o._id, isPublished: o.isPublished, instructors: o.instructors ?? [] } : null,
      isMandatory: Boolean(e.isMandatory),
      extraHours: staffEntryInfo(e, linked), // "Pending extra hours · EH-0056 · <status>" (null for a normal course)
      slots,
    };
  });

  const { issues } = validation;
  const status = schedule.status;
  const why = (ok, reason) => (ok ? null : reason);
  const canMarkReady = status === SCHEDULE_STATUS.DRAFT && issues.length === 0;
  const canProcess = status === SCHEDULE_STATUS.READY && issues.length === 0 && blockers.length === 0;
  const plural = (n) => `${n} validation issue${n === 1 ? '' : 's'}`;

  const reopenClosed = status === SCHEDULE_STATUS.PROCESSED && isDeadlinePassed(schedule.term, 'advising');
  return {
    _id: schedule._id,
    status,
    version: schedule.version,
    advising: advisingState(schedule.term),
    processedAt: schedule.processedAt,
    updatedAt: schedule.updatedAt,
    term: termView(schedule.term),
    student: student
      ? {
          _id: student._id,
          fullName: student.fullName,
          email: student.email,
          studentId: student.student?.studentId,
          major: student.student?.major,
          currentSemester: student.student?.currentSemester,
          academicStanding: student.student?.academicStanding,
          completedHours: student.student?.completedHours,
          workflow: { status: student.student?.workflow?.status ?? null, blockingStep: student.student?.workflow?.blockingStep ?? null },
        }
      : null,
    advisor: advisor ? { _id: advisor._id, fullName: advisor.fullName, email: advisor.email } : null,
    entries,
    bachelorProject: schedule.bachelorProject ? { season: schedule.bachelorProject.season } : null, // req 60
    totals: validation.totals,
    validation: {
      issues,
      notes: validation.notes,
      blockers,
      canMarkReady,
      canProcess,
      canReopen: status === SCHEDULE_STATUS.PROCESSED && !reopenClosed, // a processed schedule cannot be reopened after the advising deadline
      reopenReason: reopenClosed ? reopenClosedMessage(schedule.term) : null,
      readyReason: why(canMarkReady, status !== SCHEDULE_STATUS.DRAFT ? 'Only a draft can be marked ready' : `Fix the ${plural(issues.length)} first`),
      processReason: why(
        canProcess,
        status !== SCHEDULE_STATUS.READY
          ? 'Only a schedule that is ready for student review can be processed'
          : issues.length
            ? `Fix the ${plural(issues.length)} first`
            : 'Resolve the blocking requests first'
      ),
    },
  };
}

/** 200 { schedule } (see scheduleDetails). 404 not found, 403 another advisor's student. */
export const getAdvisingSchedule = asyncHandler(async (req, res) => {
  const schedule = await loadSchedule(req.params.id, req.user);
  res.json({ schedule: await scheduleDetails(schedule) });
});

// ---------------------------------------------------------------- actions (reqs 80-82)

/** Writes the student's workflow status + blocking step (derived from the action just done, never from a form). */
function setWorkflow(studentId, { status, blockingStep }, session) {
  return User.updateOne(
    { _id: studentId },
    { $set: { 'student.workflow.status': status, 'student.workflow.blockingStep': blockingStep, 'student.workflow.updatedAt': new Date() } },
    { session }
  );
}

/**
 * Runs one action inside a Mongo transaction: loads the schedule (ownership checked), calls `action(schedule, session)`,
 * then answers with the refreshed details. Anything thrown inside rolls the whole action back.
 */
async function runAction(req, res, action, after) {
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const schedule = await loadSchedule(req.params.id, req.user, { session });
      await action(schedule, session);
    });
  } finally {
    await session.endSession();
  }
  const fresh = await loadSchedule(req.params.id, req.user);
  if (after) await after(fresh); // after the commit, e.g. Module 2's notification (never throws)
  res.json({ schedule: await scheduleDetails(fresh) });
}

/** The status change itself: only if the schedule is still in `from` at the same version (nobody acted meanwhile). */
async function moveStatus(schedule, from, set, session) {
  const result = await StudentSchedule.updateOne({ _id: schedule._id, status: from, version: schedule.version }, set, { session });
  if (result.modifiedCount !== 1) throw new ApiError(409, 'The schedule was changed at the same moment. Reload the page and try again');
}

const issuesError = (issues, what) =>
  new ApiError(409, `The schedule has ${issues.length} validation issue${issues.length === 1 ? '' : 's'}. Fix ${issues.length === 1 ? 'it' : 'them'} before ${what}`, { issues });

// ---------------------------------------------------------------- POST /api/schedules/advising-schedules/:id/ready   (req 80)

/**
 * Marks a complete, valid DRAFT "Ready for Student Review": the student can now see it (read-only) and ask for slot
 * changes; its groups can no longer be changed directly (Module 7 only edits drafts).
 *   draft -> ready_for_review; workflow "Ready for Student Review" / "Student is reviewing the schedule".
 * 409: not a draft, no courses, or any validation issue (details.issues).   200 { schedule }
 */
export const markReady = asyncHandler(async (req, res) => {
  await runAction(req, res, async (schedule, session) => {
    if (schedule.status !== SCHEDULE_STATUS.DRAFT) throw new ApiError(409, 'Only a draft schedule can be marked ready for student review');
    if (schedule.entries.length === 0) throw new ApiError(409, 'Add at least one course before marking the schedule ready');
    const { issues } = await validateSchedule(schedule, schedule.student, { session });
    if (issues.length) throw issuesError(issues, 'marking it ready');
    await moveStatus(schedule, SCHEDULE_STATUS.DRAFT, { $set: { status: SCHEDULE_STATUS.READY } }, session);
    await setWorkflow(schedule.student._id, WORKFLOW.READY, session);
  }, async (fresh) => {
    await syncAdvisingWorkflow(fresh.student._id); // a pending request or payment already changes the status (req 6)
    await notifyScheduleReady(fresh.student._id, req.user); // Module 2, req 117
  });
});

// ---------------------------------------------------------------- POST /api/schedules/advising-schedules/:id/process   (req 81)

/**
 * Processes a valid schedule that is ready for student review.
 *   ready_for_review -> processed, processedAt = now; workflow "Processed" (no blocking step);
 *   one "processed" entry in the activity history (req 123) at the current version, by the logged-in staff member.
 * 409: not ready_for_review; any validation issue (details.issues); a pending slot-change request or an unresolved
 *      extra-hours request (details.blockers).   200 { schedule }
 */
export const processSchedule = asyncHandler(async (req, res) => {
  await runAction(req, res, async (schedule, session) => {
    if (schedule.status !== SCHEDULE_STATUS.READY) throw new ApiError(409, 'Only a schedule that is ready for student review can be processed');
    const { issues } = await validateSchedule(schedule, schedule.student, { session });
    if (issues.length) throw issuesError(issues, 'processing it');
    const blockers = await processBlockers(schedule, { session });
    if (blockers.length) {
      throw new ApiError(409, `The schedule can't be processed yet: ${blockers.map((b) => b.message.charAt(0).toLowerCase() + b.message.slice(1)).join('; ')}`, { blockers });
    }
    await moveStatus(schedule, SCHEDULE_STATUS.READY, { $set: { status: SCHEDULE_STATUS.PROCESSED, processedAt: new Date() } }, session);
    await setWorkflow(schedule.student._id, WORKFLOW.PROCESSED, session);
    await logActivity({ student: schedule.student, action: SCHEDULE_ACTIONS.PROCESSED, scheduleVersion: schedule.version, performedBy: req.user, session });
  }, (fresh) => notifyScheduleProcessed(fresh.student._id, req.user)); // Module 2, req 117
});

// ---------------------------------------------------------------- POST /api/schedules/advising-schedules/:id/reopen   (req 82)

const REASON_MAX = 500;

/**
 * Reopens a PROCESSED schedule so it can be changed: it goes back to a draft, hidden from the student until it is
 * marked ready again (req 80).
 *   processed -> draft, version + 1, processedAt cleared;
 *   workflow "Reopened" / "Advisor must update the schedule and mark it ready";
 *   one "reopened" entry in the activity history at the NEW version, with the reason, by the logged-in staff member.
 * Body { reason } (required, up to 500 characters). 400 no reason; 409 not processed, or the advising deadline has passed.   200 { schedule }
 */
export const reopenSchedule = asyncHandler(async (req, res) => {
  const reason = String(req.body?.reason ?? '').trim();
  if (!reason) throw new ApiError(400, 'A reason is required to reopen a schedule');
  if (reason.length > REASON_MAX) throw new ApiError(400, `Keep the reason under ${REASON_MAX} characters`);

  await runAction(req, res, async (schedule, session) => {
    if (schedule.status !== SCHEDULE_STATUS.PROCESSED) throw new ApiError(409, 'Only a processed schedule can be reopened');
    if (isDeadlinePassed(schedule.term, 'advising')) throw new ApiError(409, reopenClosedMessage(schedule.term)); // every role
    const version = schedule.version + 1;
    await moveStatus(schedule, SCHEDULE_STATUS.PROCESSED, { $set: { status: SCHEDULE_STATUS.DRAFT, version, processedAt: null } }, session);
    await setWorkflow(schedule.student._id, WORKFLOW.REOPENED, session);
    await logActivity({ student: schedule.student, action: SCHEDULE_ACTIONS.REOPENED, scheduleVersion: version, performedBy: req.user, reason, session });
  }, (fresh) => notifyScheduleReopened(fresh.student._id, reason, req.user)); // Module 2, reqs 117, 120
});

// ---------------------------------------------------------------- POST /api/schedules/advising-schedules/:id/back-to-draft

/**
 * Takes a READY schedule back to a draft so the advisor / coordinator can change it (req 80 makes a Ready schedule read-only,
 * and a pending slot-change request even blocks processing it).
 *   ready_for_review -> draft, version + 1;
 *   the student no longer sees it until it is marked ready again (req 80);
 *   workflow "Draft" with the blocking step worked out from the draft (draftBlockingStep);
 *   one "back_to_draft" entry in the activity history at the NEW version, with the reason, by the logged-in staff member.
 *   Seats stay as they are: the groups already chosen keep their seats.
 * Body { reason } (required, 10 to 500 characters). 400 no / short reason; 409 not ready_for_review, or a slot-change request is pending.
 * 200 { schedule }
 */
export const backToDraft = asyncHandler(async (req, res) => {
  const reason = String(req.body?.reason ?? '').trim();
  if (reason.length < 10) throw new ApiError(400, 'Explain why this schedule goes back to a draft (at least 10 characters)');
  if (reason.length > REASON_MAX) throw new ApiError(400, `Keep the reason under ${REASON_MAX} characters`);

  await runAction(req, res, async (schedule, session) => {
    if (schedule.status !== SCHEDULE_STATUS.READY) throw new ApiError(409, 'Only a schedule that is ready for student review can go back to a draft');
    const pending = await SlotChangeRequest.countDocuments({ schedule: schedule._id, status: SLOT_CHANGE_STATUSES.PENDING }).session(session);
    if (pending > 0) throw new ApiError(409, 'Decide the pending slot-change request first.');
    const version = schedule.version + 1;
    await moveStatus(schedule, SCHEDULE_STATUS.READY, { $set: { status: SCHEDULE_STATUS.DRAFT, version } }, session);
    const { issues } = await validateSchedule(schedule, schedule.student, { session });
    await setWorkflow(schedule.student._id, { status: 'Draft', blockingStep: draftBlockingStep(schedule, issues) }, session);
    await logActivity({ student: schedule.student, action: SCHEDULE_ACTIONS.BACK_TO_DRAFT, scheduleVersion: version, performedBy: req.user, reason, session });
  });
  // no notification is sent: notifyScheduleReopened is worded for a PROCESSED schedule (and starts a refund check), so it does not fit
});
