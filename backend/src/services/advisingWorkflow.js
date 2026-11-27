import { User, StudentSchedule, SlotChangeRequest, ExtraHoursRequest, SETTLEMENT_STATUSES } from '../models/index.js';

/**
 * Derives an advising student's workflow status from the records behind it (req 6: never picked, never seeded).
 *
 *   await syncAdvisingWorkflow(studentId);   // after anything that changes a request, a payment choice or the schedule
 *
 * It only works while the schedule is READY for review. Draft, Processed and Reopened belong to the schedule actions
 * (Module 9) and are never touched here. For a ready schedule the first rule that matches wins:
 *
 *   a slot-change request is pending            -> Change Request Pending
 *   an extra-hours request is pending           -> Pending Approval          (waits for the Coordinator)
 *   an approved request awaits a payment choice -> Awaiting Payment Choice   (waits for the student; a FAILED payment too)
 *   the blocking step names the request: "Waiting for the student to settle extra hours (EH-0053)"
 *   a request was deferred to the installment   -> Deferred to Next Installment
 *   requests exist and all are settled          -> Ready to Process          (the advisor can process it)
 *   no requests at all                          -> Ready for Student Review
 */
export const REVIEW_PHASE = Object.freeze({
  REVIEW: { status: 'Ready for Student Review', blockingStep: 'Student is reviewing the schedule' },
  SLOT_CHANGE: { status: 'Change Request Pending', blockingStep: 'Advisor must review the slot change request' },
  APPROVAL: { status: 'Pending Approval', blockingStep: 'Coordinator must decide the extra-hours request' },
  PAYMENT_CHOICE: { status: 'Awaiting Payment Choice', blockingStep: 'Student must choose how to pay for the extra hours' },
  DEFERRED: { status: 'Deferred to Next Installment', blockingStep: 'Payment is deferred; the advisor can process the schedule' },
  READY_TO_PROCESS: { status: 'Ready to Process', blockingStep: 'Advisor can process the schedule' },
});
const PHASE_STATUSES = new Set(Object.values(REVIEW_PHASE).map((p) => p.status));

export async function syncAdvisingWorkflow(studentId, now = new Date()) {
  const user = await User.findById(studentId).select('student.studentType student.workflow').lean();
  if (!user?.student || user.student.studentType !== 'advising') return null;
  const current = user.student.workflow?.status ?? null;
  // only a student already in the review phase (the schedule was marked ready) is derived
  if (current !== null && !PHASE_STATUSES.has(current)) return current;

  const schedule = await StudentSchedule.findOne({ student: studentId, status: 'ready_for_review' }).select('_id term').lean();
  if (!schedule) return current;

  const forTerm = { student: studentId, $or: [{ term: schedule.term }, { term: null }], settlementStatus: { $nin: [SETTLEMENT_STATUSES.CANCELLED, SETTLEMENT_STATUSES.REFUNDED] } };
  const [pendingSlot, requests] = await Promise.all([
    SlotChangeRequest.countDocuments({ student: studentId, status: 'pending' }),
    ExtraHoursRequest.find({ ...forTerm, status: { $in: ['pending', 'approved', 'paid'] } }).select('status settlementStatus reference').lean(),
  ]);

  // The blocking step names the request: "Waiting for the student to settle extra hours (EH-0053)" (req 81)
  const refs = (list) => {
    const r = list.map((x) => x.reference).filter(Boolean);
    return r.length ? ` (${r.join(', ')})` : '';
  };
  const waitingApproval = requests.filter((r) => r.status === 'pending');
  // approved but not settled: awaiting the payment choice, or the payment FAILED
  const unsettled = requests.filter(
    (r) => r.status === 'approved' && [SETTLEMENT_STATUSES.AWAITING_CHOICE, SETTLEMENT_STATUSES.FAILED].includes(r.settlementStatus ?? SETTLEMENT_STATUSES.AWAITING_CHOICE)
  );
  let phase = REVIEW_PHASE.REVIEW;
  if (pendingSlot > 0) phase = REVIEW_PHASE.SLOT_CHANGE;
  else if (waitingApproval.length) phase = { ...REVIEW_PHASE.APPROVAL, blockingStep: `Waiting for the Coordinator to approve extra hours${refs(waitingApproval)}` };
  else if (unsettled.length) phase = { ...REVIEW_PHASE.PAYMENT_CHOICE, blockingStep: `Waiting for the student to settle extra hours${refs(unsettled)}` };
  else if (requests.some((r) => r.settlementStatus === SETTLEMENT_STATUSES.DEFERRED)) phase = REVIEW_PHASE.DEFERRED;
  else if (requests.length > 0) phase = REVIEW_PHASE.READY_TO_PROCESS;

  if (current !== phase.status || user.student.workflow?.blockingStep !== phase.blockingStep) {
    await User.updateOne(
      { _id: studentId },
      { $set: { 'student.workflow.status': phase.status, 'student.workflow.blockingStep': phase.blockingStep, 'student.workflow.updatedAt': now } }
    );
  }
  return phase.status;
}
