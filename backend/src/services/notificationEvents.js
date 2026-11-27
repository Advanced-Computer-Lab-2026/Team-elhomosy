import { User, Term } from '../models/index.js';
import { ExtraHoursRequest, SETTLEMENT_STATUSES } from '../models/ExtraHoursRequest.js';
import { ROLES, STUDENT_TYPES, NOTIFICATION_TYPES } from '../constants/enums.js';
import { createNotification } from '../utils/notify.js';
import { syncCalendarForStudent } from './googleCalendar.js';

/**
 * Module 2 (reqs 117, 119, 120): one function per workflow event, so every module sends the same, complete
 * notification with one line after its action succeeded:
 *
 *   import { notifyScheduleProcessed } from '../services/notificationEvents.js';
 *   await notifyScheduleProcessed(studentId, req.user);
 *
 * Rules kept here, not in every controller:
 * - NOTHING here ever throws: a failed notification never undoes or fails the real action (errors are logged).
 * - Req 117: a student only gets events for their own student type and their own requests. Advising-only events
 *   are dropped for a normal student (and the other way round).
 * - Req 120: "every coordinator" = every active coordinator account.
 */

const STAFF_LABEL = { [ROLES.ADVISOR]: 'Advisor', [ROLES.COORDINATOR]: 'Coordinator', [ROLES.ADMIN]: 'Administrator' };
/** "Dr. Ahmed Mansour (Advisor)", or the system when nobody acted. */
export const senderOf = (user) => (user?.fullName ? `${user.fullName} (${STAFF_LABEL[user.role] ?? 'Student'})` : 'GUC Scheduling (automatic)');

const egp = (n) => `EGP ${Number(n ?? 0).toLocaleString('en-US')}`;
const termName = (t) => (t ? `${t.season} ${t.academicYear}` : 'the current term');
const idOf = (x) => (x && typeof x === 'object' && x._id ? x._id : x);

async function safely(what, fn) {
  try {
    return await fn();
  } catch (err) {
    console.error(`Notification (${what}) failed:`, err.message);
    return null;
  }
}

/** The student, only if they exist and have the expected student type (req 117). */
async function studentOfType(studentId, type) {
  const student = await User.findOne({ _id: idOf(studentId), role: ROLES.STUDENT }, 'fullName email student.studentId student.studentType student.assignedAdvisor').lean();
  if (!student) return null;
  if (type && student.student?.studentType !== type) return null;
  return student;
}

/** Sends one notification to every active coordinator. Returns how many were created. */
export async function notifyCoordinators(payload) {
  return (
    (await safely(payload.type, async () => {
      const coordinators = await User.find({ role: ROLES.COORDINATOR, isActive: true }, '_id').lean();
      const results = await Promise.allSettled(coordinators.map((c) => createNotification({ ...payload, userId: c._id })));
      return results.filter((r) => r.status === 'fulfilled').length;
    })) ?? 0
  );
}

const currentTermName = async () => termName(await Term.findOne({ isCurrent: true }, 'season academicYear').lean());

// ================================================================ advising student: schedule lifecycle (req 117, Module 9)

/** Req 80: the schedule is ready for the student to review. */
export function notifyScheduleReady(studentId, actor) {
  return safely('schedule_ready_for_review', async () => {
    const student = await studentOfType(studentId, STUDENT_TYPES.ADVISING);
    if (!student) return null;
    const term = await currentTermName();
    return createNotification({
      userId: student._id,
      type: NOTIFICATION_TYPES.SCHEDULE_READY_FOR_REVIEW,
      title: 'Your schedule is ready for review',
      message: `Your ${term} schedule is ready. Review it and ask for slot changes before the advising deadline if needed.`,
      details:
        `Your advisor finished your ${term} schedule and marked it ready for your review.\n\n` +
        'You can now see it (read-only) on My Schedule. If a lecture, tutorial or lab slot does not work for you, ' +
        'request a change on Schedule Changes before the advising deadline.',
      sender: senderOf(actor),
      link: '/my-schedule',
    });
  });
}

/** Req 81: the schedule was processed (final). Also refreshes a connected Google Calendar (req 116). */
export function notifyScheduleProcessed(studentId, actor) {
  return safely('schedule_processed', async () => {
    const student = await studentOfType(studentId, STUDENT_TYPES.ADVISING);
    if (!student) return null;
    const term = await currentTermName();
    const created = await createNotification({
      userId: student._id,
      type: NOTIFICATION_TYPES.SCHEDULE_PROCESSED,
      title: 'Your schedule was processed',
      message: `Your ${term} schedule is final. You can sync it to your calendar.`,
      details:
        `Your ${term} schedule has been processed and is now final.\n\n` +
        'See it on My Schedule, download it, or add it to Google Calendar from Calendar Sync. ' +
        'If your calendar is already connected, it is updated automatically.',
      sender: senderOf(actor),
      link: '/my-schedule',
    });
    await syncCalendarForStudent(student); // never throws; does nothing without a connected calendar
    return created;
  });
}

/**
 * Req 82: the processed schedule was reopened (back to draft, hidden until it is ready again), with the reason.
 * Req 120: when the student already paid for, or deferred, extra hours this term, the Coordinator may have to refund
 * or cancel them, so every coordinator is told a financial reversal may need action.
 */
export function notifyScheduleReopened(studentId, reason, actor) {
  return safely('schedule_reopened', async () => {
    const student = await studentOfType(studentId, STUDENT_TYPES.ADVISING);
    if (!student) return null;
    const term = await currentTermName();
    const created = await createNotification({
      userId: student._id,
      type: NOTIFICATION_TYPES.SCHEDULE_REOPENED,
      title: 'Your schedule was reopened',
      message: `Your ${term} schedule was reopened for changes${reason ? `: ${reason}` : '.'}`,
      details:
        `Your processed ${term} schedule was reopened so your advisor can change it.\n\n` +
        (reason ? `Reason: ${reason}\n\n` : '') +
        'You will not see it until your advisor marks it ready for review again. You will get a notification then.',
      sender: senderOf(actor),
      link: '/my-schedule',
    });

    const settled = await ExtraHoursRequest.find(
      { student: student._id, settlementStatus: { $in: [SETTLEMENT_STATUSES.PAID, SETTLEMENT_STATUSES.DEFERRED] } },
      'reference amount settlementStatus'
    ).lean();
    if (settled.length) {
      const list = settled.map((r) => `${r.reference ?? 'Extra hours'} (${egp(r.amount)}, ${r.settlementStatus})`).join(', ');
      await notifyFinancialReversalNeeded({
        student,
        message: `${student.fullName}'s schedule was reopened and has settled extra hours: check if a refund or cancellation is needed.`,
        details:
          `${student.fullName} (${student.student?.studentId}) had their processed ${term} schedule reopened` +
          (reason ? ` (reason: ${reason})` : '') +
          `.\n\nSettled extra-hours requests: ${list}.\n\nIf these hours are no longer part of the schedule, refund the payment ` +
          'or cancel the deferred charge from Extra-Hours Records.',
        actor,
      });
    }
    return created;
  });
}

// ================================================================ advising student: payments (req 117, Modules 3 and 4)

/** Req 91: a pay-now payment (wallet or gateway) succeeded. `record` = the FinancialRecord. */
export function notifyPaymentCompleted(record) {
  return safely('payment_completed', async () => {
    const student = await studentOfType(record.student, STUDENT_TYPES.ADVISING);
    if (!student) return null;
    const by = record.method === 'gateway' ? 'card' : 'wallet';
    return createNotification({
      userId: student._id,
      type: NOTIFICATION_TYPES.PAYMENT_COMPLETED,
      title: 'Payment received',
      message: `You paid ${egp(record.amount)} by ${by} for your extra hours. Your hours are now active.`,
      details: `Payment reference: ${record.gatewayTransactionId ?? record.reference}.\n\nDownload the receipt from Extra Hours.`,
      link: '/my-extra-hours',
    });
  });
}

/** Req 92: the student added the amount to the next installment. `charge` = the outstanding FinancialRecord. */
export function notifyDeferredChargeAdded(charge) {
  return safely('deferred_charge_added', async () => {
    const student = await studentOfType(charge.student, STUDENT_TYPES.ADVISING);
    if (!student) return null;
    const installment = charge.installment?.label ? ` (${charge.installment.label})` : '';
    return createNotification({
      userId: student._id,
      type: NOTIFICATION_TYPES.DEFERRED_CHARGE_ADDED,
      title: 'Added to your next installment',
      message: `${egp(charge.amount)} was added to your next installment${installment}. Your extra hours are active now.`,
      details:
        `A deferred charge of ${egp(charge.amount)} (reference ${charge.reference}) was added to your next installment${installment}. ` +
        'It is not paid yet: you pay it with that installment.\n\nNothing was taken from your wallet.',
      link: '/my-extra-hours',
    });
  });
}

/** Req 102: a paid charge was refunded to the wallet, or an unpaid deferred charge was cancelled. */
export function notifyReversal(record, actor) {
  return safely('refund_issued', async () => {
    const student = await studentOfType(record.student, STUDENT_TYPES.ADVISING);
    if (!student) return null;
    const refund = record.reversal?.kind === 'refund';
    const reason = record.reversal?.reason;
    return createNotification({
      userId: student._id,
      type: NOTIFICATION_TYPES.REFUND_ISSUED,
      title: refund ? 'Refund to your wallet' : 'Deferred charge cancelled',
      message: refund
        ? `${egp(record.amount)} was refunded to your wallet. The related extra hours are no longer active.`
        : `Your deferred charge of ${egp(record.amount)} was cancelled. The related extra hours are no longer active.`,
      details:
        (refund
          ? `Your payment ${record.reference} of ${egp(record.amount)} was refunded to your wallet.`
          : `The deferred charge ${record.reference} of ${egp(record.amount)} was removed from your next installment. Your wallet was not changed.`) +
        (reason ? `\n\nReason: ${reason}` : ''),
      sender: senderOf(actor),
      link: refund ? '/wallet' : '/my-extra-hours',
    });
  });
}

// ================================================================ graduation plans and exit exams (reqs 117, 120; Modules 4 and 10)

/** Req 107 -> 120: an advisor submitted a graduation plan. */
export function notifyGraduationPlanSubmitted(plan, actor) {
  return safely('graduation_plan_submitted', async () => {
    const student = await studentOfType(plan.student);
    if (!student) return 0;
    return notifyCoordinators({
      type: NOTIFICATION_TYPES.GRADUATION_PLAN_SUBMITTED,
      title: 'Graduation plan to review',
      message: `${senderOf(actor).replace(/ \(.*\)$/, '')} submitted a graduation plan for ${student.fullName} (${student.student?.studentId}).`,
      details: `The plan covers ${plan.terms?.length ?? 0} term(s). Accept it or reject it with a response note.`,
      sender: senderOf(actor),
      link: `/students/${student._id}/graduation-plan`,
    });
  });
}

/** Req 113 -> 117: the Coordinator accepted or rejected a graduation plan. Only the accepted one reaches the student. */
export function notifyGraduationPlanDecided(plan, actor) {
  return safely('graduation_plan_decided', async () => {
    const accepted = plan.status === 'Accepted';
    const note = plan.coordinatorNotes ? `\n\nNote from the Coordinator: ${plan.coordinatorNotes}` : '';
    const student = await studentOfType(plan.student, STUDENT_TYPES.ADVISING);
    const jobs = [];
    if (student && accepted) {
      jobs.push(
        createNotification({
          userId: student._id,
          type: NOTIFICATION_TYPES.GRADUATION_PLAN_DECIDED,
          title: 'Your graduation plan was accepted',
          message: 'The Coordinator accepted your graduation plan. You are expected to graduate within one year.',
          details: `Your graduation plan was accepted. See every remaining course and the term it is planned in on Graduation Plan.${note}`,
          sender: senderOf(actor),
          link: '/my-graduation-plan',
        })
      );
    }
    if (plan.advisor) {
      jobs.push(
        createNotification({
          userId: idOf(plan.advisor),
          type: NOTIFICATION_TYPES.GRADUATION_PLAN_DECIDED,
          title: `Graduation plan ${accepted ? 'accepted' : 'rejected'}`,
          message: `The plan for ${student?.fullName ?? 'your student'} was ${accepted ? 'accepted' : 'rejected and returned to you as a draft'}.`,
          details: `${accepted ? 'The plan is final.' : 'Update the plan and submit it again.'}${note}`,
          sender: senderOf(actor),
          link: `/advising-students/${idOf(plan.student)}/graduation-plan`,
        })
      );
    }
    await Promise.allSettled(jobs);
  });
}

/** Req 108 -> 120: an advisor asked for an exit exam. */
export function notifyExitExamRequested(request, actor) {
  return safely('exit_exam_requested', async () => {
    const student = await studentOfType(request.student);
    if (!student) return 0;
    return notifyCoordinators({
      type: NOTIFICATION_TYPES.EXIT_EXAM_REQUESTED,
      title: 'Exit-exam request to review',
      message: `Exit exam requested for ${student.fullName} (${student.student?.studentId}) in ${request.courseCode}.`,
      details: `Why the course cannot be placed in a next term: ${request.reason || '—'}\n\nApprove or reject it with a response note.`,
      sender: senderOf(actor),
      link: `/students/${student._id}/graduation-plan`,
    });
  });
}

/** Req 109 -> 117: the Coordinator approved or rejected the exit exam (student and the advisor who asked). */
export function notifyExitExamDecided(request, actor) {
  return safely('exit_exam_decided', async () => {
    const approved = request.status === 'Approved';
    const note = request.coordinatorNotes ? `\n\nResponse from the Coordinator: ${request.coordinatorNotes}` : '';
    const student = await studentOfType(request.student, STUDENT_TYPES.ADVISING);
    const jobs = [];
    if (student) {
      jobs.push(
        createNotification({
          userId: student._id,
          type: NOTIFICATION_TYPES.EXIT_EXAM_DECIDED,
          title: `Exit-exam request ${approved ? 'approved' : 'rejected'}`,
          message: approved
            ? `You can take an exit exam for ${request.courseCode} instead of repeating it.`
            : `Your exit-exam request for ${request.courseCode} was rejected. The course must be placed in a term.`,
          details: `Course: ${request.courseCode}. Status: ${request.status}.${note}`,
          sender: senderOf(actor),
          link: '/my-graduation-plan',
        })
      );
    }
    if (request.advisor) {
      jobs.push(
        createNotification({
          userId: idOf(request.advisor),
          type: NOTIFICATION_TYPES.EXIT_EXAM_DECIDED,
          title: `Exit exam ${approved ? 'approved' : 'rejected'}`,
          message: `${student?.fullName ?? 'Your student'}'s exit exam for ${request.courseCode} was ${approved ? 'approved' : 'rejected'}.`,
          details: `${approved ? 'The graduation plan may leave this course unassigned.' : 'Place the course in a valid term of the graduation plan.'}${note}`,
          sender: senderOf(actor),
          link: `/advising-students/${idOf(request.student)}/graduation-plan`,
        })
      );
    }
    await Promise.allSettled(jobs);
  });
}

/** Req 64 -> 120: an advisor asked to remove a mandatory course. */
export function notifyMandatoryRemovalRequested(request, actor) {
  return safely('mandatory_removal_requested', async () => {
    const student = await studentOfType(request.student);
    if (!student) return 0;
    return notifyCoordinators({
      type: NOTIFICATION_TYPES.MANDATORY_REMOVAL_REQUESTED,
      title: 'Mandatory-course removal to review',
      message: `Removal of ${request.courseCode} from ${student.fullName}'s (${student.student?.studentId}) mandatory courses was requested.`,
      details: `Reason: ${request.reason || '—'}\n\nApprove or reject it with a response note.`,
      sender: senderOf(actor),
      link: `/removal-requests/${request._id}`,
    });
  });
}

/**
 * Req 69: the Coordinator approved or rejected a mandatory-course removal. Tells the Advisor who asked for it and, when
 * the student has been reassigned since, the student's CURRENT Advisor too (who now works on the schedule). Both see the
 * request in their Removals page.
 */
export function notifyMandatoryRemovalDecided(request, actor) {
  return safely('mandatory_removal_decided', async () => {
    const approved = request.status === 'Approved';
    const student = await studentOfType(request.student);
    const who = student ? `${student.fullName} (${student.student?.studentId})` : 'your student';
    const note = request.coordinatorNotes ? `

Response from the Coordinator: ${request.coordinatorNotes}` : '';
    const requester = request.advisor ? String(idOf(request.advisor)) : null;
    const current = student?.student?.assignedAdvisor ? String(idOf(student.student.assignedAdvisor)) : null;
    const result = approved ? 'approved' : 'rejected';

    const send = (userId, link) =>
      createNotification({
        userId,
        type: NOTIFICATION_TYPES.MANDATORY_REMOVAL_DECIDED,
        title: `Course removal ${result}`,
        message: `Removing ${request.courseCode} from ${student?.fullName ?? 'your student'}'s mandatory courses was ${result}.`,
        details: approved
          ? `The Coordinator approved removing ${request.courseCode} from the mandatory courses of ${who}. It no longer has to be in the schedule.${note}`
          : `The Coordinator rejected removing ${request.courseCode} from the mandatory courses of ${who}. The course stays mandatory.${note}`,
        sender: senderOf(actor),
        link,
      });

    const jobs = [];
    const link = `/removal-requests?open=${request._id}`;
    if (requester) jobs.push(send(requester, link));
    if (current && current !== requester) jobs.push(send(current, link));
    await Promise.allSettled(jobs);
  });
}

/** Req 120: a refund or a cancellation of a deferred charge needs the Coordinator's action. */
export function notifyFinancialReversalNeeded({ student, message, details, actor }) {
  return notifyCoordinators({
    type: NOTIFICATION_TYPES.FINANCIAL_REVERSAL_REQUESTED,
    title: 'Financial reversal may be needed',
    message,
    details,
    sender: senderOf(actor),
    link: `/financial-records?search=${encodeURIComponent(student?.student?.studentId ?? '')}`,
  });
}
