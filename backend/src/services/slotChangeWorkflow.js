import { User, SlotChangeRequest } from '../models/index.js';
import { PENDING_REQUEST_TYPES } from '../constants/enums.js';
import { syncAdvisingWorkflow } from './advisingWorkflow.js';

/**
 * MODULE 7 (SHARED with Module 5): keeps a student's workflow in step with their slot-change requests.
 *
 *   await syncSlotChangeWorkflow(studentId);   // after create, withdraw, approve or reject
 *
 * While the student has a PENDING request:
 *   - 'slot_change' is in student.workflow.pendingRequestTypes (Module 4/5 filters use it)
 *   - "Ready for Student Review" becomes "Change Request Pending"
 * When none is pending any more, both go back. Any OTHER status (e.g. "Awaiting Payment Choice") is left alone,
 * because it belongs to another module's step.
 */
const PENDING_STATUS = 'Change Request Pending';
const REVIEW_STATUS = 'Ready for Student Review';
const BLOCKING_PENDING = 'Advisor must review the slot change request';
const BLOCKING_REVIEW = 'Student is reviewing the schedule';

export async function syncSlotChangeWorkflow(studentId, now = new Date()) {
  const [pending, user] = await Promise.all([
    SlotChangeRequest.countDocuments({ student: studentId, status: 'pending' }),
    User.findById(studentId).select('student.workflow').lean(),
  ]);
  if (!user?.student) return null;

  const workflow = user.student.workflow ?? {};
  const types = new Set(workflow.pendingRequestTypes ?? []);
  const set = { 'student.workflow.updatedAt': now };

  if (pending > 0) {
    types.add(PENDING_REQUEST_TYPES.SLOT_CHANGE);
    if (workflow.status === REVIEW_STATUS) {
      set['student.workflow.status'] = PENDING_STATUS;
      set['student.workflow.blockingStep'] = BLOCKING_PENDING;
    }
  } else {
    types.delete(PENDING_REQUEST_TYPES.SLOT_CHANGE);
    if (workflow.status === PENDING_STATUS) {
      set['student.workflow.status'] = REVIEW_STATUS;
      set['student.workflow.blockingStep'] = BLOCKING_REVIEW;
    }
  }
  set['student.workflow.pendingRequestTypes'] = [...types];

  await User.updateOne({ _id: studentId }, { $set: set });
  await syncAdvisingWorkflow(studentId, now); // extra hours and payment steps (req 6)
  return { pending, status: set['student.workflow.status'] ?? workflow.status ?? null };
}