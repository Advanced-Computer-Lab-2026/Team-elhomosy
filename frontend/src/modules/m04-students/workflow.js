/**
 * MODULE 4: how a student's stored workflow (User.student.workflow: status, blockingStep, updatedAt) is shown on the
 * Students list. Nothing here is typed in: it only reads what the workflow actions wrote.
 *
 * WHO IT WAITS ON comes ONLY from the blocking step's wording (the text every module writes):
 *   "Coordinator must …"                         -> you (the coordinator)
 *   "Advisor must …"                             -> the advisor (incl. "Advisor must review the slot-change request")
 *   "Student is …" / "Waiting for a student …"   -> the student
 *   no blocking step                             -> done
 *
 * STAGES differ per student type (each dot has its stage name as a tooltip):
 *   advising  Advisor → Draft → Student review → Processed
 *             Not Started (or "Coordinator must assign an advisor") = 1, Draft + Reopened = 2,
 *             Ready for Student Review + Change Request Pending (+ the payment/approval states) = 3, Processed = done
 *   normal    Group → Swap → Scheduled
 *             no group = 1, Swap Request Open = 2, Schedule Assigned / Swap Completed / Withdrawn / Expired = done
 */

export const WAIT = Object.freeze({ YOU: 'you', ADVISOR: 'advisor', STUDENT: 'student', DONE: 'done', OTHER: 'other' });

/** Who the student is waiting on, from the blocking step alone. */
export function waitingOn(blockingStep) {
  const step = String(blockingStep ?? '').trim();
  if (!step) return WAIT.DONE;
  if (/^coordinator\b/i.test(step)) return WAIT.YOU;
  if (/^advisor\b/i.test(step)) return WAIT.ADVISOR;
  if (/^student\b|^waiting for a student\b/i.test(step)) return WAIT.STUDENT;
  return WAIT.OTHER;
}

export const STAGES = {
  advising: ['Advisor', 'Draft', 'Student review', 'Processed'],
  normal: ['Group', 'Swap', 'Scheduled'],
};

const ADVISING_STAGE = {
  'Not Started': 1,
  Draft: 2,
  Reopened: 2,
  'Ready for Student Review': 3,
  'Change Request Pending': 3,
  'Pending Approval': 3,
  'Awaiting Payment Choice': 3,
  'Deferred to Next Installment': 3,
  'Ready to Process': 3,
};
const NORMAL_STAGE = { 'Swap Request Open': 2 };
const NORMAL_DONE = ['Schedule Assigned', 'Swap Completed', 'Swap Withdrawn', 'Swap Expired'];

/**
 * { stages, current, done }: the stage names, the 1-based stage the student is at (null when done) and whether every
 * stage is complete.
 */
export function stageOf(student) {
  const type = student.studentType === 'advising' ? 'advising' : 'normal';
  const stages = STAGES[type];
  const status = student.workflow?.status ?? null;
  if (type === 'advising') {
    if (status === 'Processed') return { stages, current: null, done: true };
    return { stages, current: ADVISING_STAGE[status] ?? 1, done: false };
  }
  if (NORMAL_DONE.includes(status)) return { stages, current: null, done: true };
  return { stages, current: NORMAL_STAGE[status] ?? 1, done: false };
}

const DAY = 24 * 60 * 60 * 1000;
/** Whole days since the workflow last changed (workflow.updatedAt). */
export const daysSince = (date) => (date ? Math.max(0, Math.floor((Date.now() - new Date(date).getTime()) / DAY)) : null);

/** The blocking steps (from /students/filter-options) that belong to each tab. */
export function stepsByWait(blockingSteps = []) {
  const out = { [WAIT.YOU]: [], [WAIT.ADVISOR]: [], [WAIT.STUDENT]: [] };
  for (const step of blockingSteps) {
    const who = waitingOn(step);
    if (out[who]) out[who].push(step);
  }
  return out;
}

/**
 * The row's action, only to pages that already exist (coordinator). Admins only get "Open →".
 *   { kind: 'assign-advisor' } | { kind: 'link', to, label, primary } | { kind: 'open', to }
 */
export function actionFor(student, isCoordinator) {
  const open = { kind: 'open', to: `/students/${student._id}` };
  if (!isCoordinator) return open;
  const step = student.workflow?.blockingStep ?? '';
  const who = waitingOn(step);
  if (who === WAIT.DONE) return open;
  if (/^coordinator must assign a schedule group/i.test(step)) {
    return { kind: 'link', to: `/student-groups?search=${encodeURIComponent(student.studentId)}`, label: 'Assign group', primary: true };
  }
  if (/^coordinator must assign an advisor/i.test(step)) return { kind: 'assign-advisor', label: 'Assign advisor', primary: true };
  if (/slot-change request/i.test(step)) {
    return { kind: 'link', to: `/slot-change-requests?search=${encodeURIComponent(student.studentId)}`, label: 'View slot change' };
  }
  if (who === WAIT.ADVISOR && student.studentType === 'advising') {
    return { kind: 'link', to: `/students/${student._id}/draft-schedule`, label: 'Open draft' };
  }
  return { kind: 'link', to: `/students/${student._id}`, label: 'Open', primary: who === WAIT.YOU };
}
