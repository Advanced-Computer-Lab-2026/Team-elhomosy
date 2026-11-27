// Frontend copy of backend/src/constants/enums.js (only what the UI needs for dropdowns/labels).
// If you change a value in the backend, change it here too.
export const MAJORS = ['CS', 'DMET', 'UNDECLARED'];
export const SEASONS = ['Winter', 'Spring', 'Summer'];
export const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];
export const COURSE_TYPES = ['core', 'elective', 'huma'];
export const SLOT_TYPES = ['lecture', 'tutorial', 'lab'];

export const ADVISING_REASON_LABELS = {
  probation: 'Probation',
  more_than_two_failed: 'More than two failed courses',
  unattended_courses: 'Unattended courses',
  undeclared_major: 'Undeclared major',
  transfer: 'Transfer',
};

export const PENDING_REQUEST_TYPE_LABELS = {
  slot_change: 'Slot change',
  extra_hours: 'Extra hours',
  mandatory_removal: 'Mandatory-course removal',
  exit_exam: 'Exit exam',
  graduation_plan: 'Graduation plan',
};

export const NORMAL_WORKFLOW_STATUSES = ['Schedule Assigned', 'Swap Request Open', 'Swap Completed', 'Swap Withdrawn', 'Swap Expired'];
export const ADVISING_WORKFLOW_STATUSES = [
  'Not Started', 'Draft', 'Ready for Student Review', 'Change Request Pending', 'Pending Approval',
  'Awaiting Payment Choice', 'Deferred to Next Installment', 'Ready to Process', 'Processed', 'Reopened',
];

export const GUC_SLOTS = [
  { slot: 1, start: '08:15', end: '09:45' },
  { slot: 2, start: '10:00', end: '11:30' },
  { slot: 3, start: '11:45', end: '13:15' },
  { slot: 4, start: '13:45', end: '15:15' },
  { slot: 5, start: '15:45', end: '17:15' },
];

// Notification.type values (Module 2). Same list as NOTIFICATION_TYPES in the backend enums.js.
export const NOTIFICATION_TYPES = Object.freeze({
  GENERAL: 'general',
  PASSWORD_CHANGED: 'password_changed',
  ADVISOR_ASSIGNED: 'advisor_assigned',
  SLOT_CHANGE_SUBMITTED: 'slot_change_submitted',
  SLOT_CHANGE_WITHDRAWN: 'slot_change_withdrawn',
  SCHEDULE_READY: 'schedule_ready',
  SWAP_REQUEST_OPEN: 'swap_request_open',
  SWAP_COMPLETED: 'swap_completed',
  SCHEDULE_READY_FOR_REVIEW: 'schedule_ready_for_review',
  SLOT_CHANGE_DECIDED: 'slot_change_decided',
  SCHEDULE_PROCESSED: 'schedule_processed',
  SCHEDULE_REOPENED: 'schedule_reopened',
  EXTRA_HOURS_DECIDED: 'extra_hours_decided',
  EXTRA_HOURS_COURSE_REMOVED: 'extra_hours_course_removed', // reqs 87, 96, 102
  PAYMENT_COMPLETED: 'payment_completed',
  DEFERRED_CHARGE_ADDED: 'deferred_charge_added',
  REFUND_ISSUED: 'refund_issued',
  GRADUATION_PLAN_DECIDED: 'graduation_plan_decided',
  EXIT_EXAM_DECIDED: 'exit_exam_decided',
  PROBATION_WARNING: 'probation_warning',
  GRADUATION_PLAN_SUBMITTED: 'graduation_plan_submitted',
  EXIT_EXAM_REQUESTED: 'exit_exam_requested',
  MANDATORY_REMOVAL_REQUESTED: 'mandatory_removal_requested',
  MANDATORY_REMOVAL_DECIDED: 'mandatory_removal_decided',
  EXTRA_HOURS_REQUESTED: 'extra_hours_requested',
  FINANCIAL_REVERSAL_REQUESTED: 'financial_reversal_requested',
  ADVISING_DEADLINE_REMINDER: 'advising_deadline_reminder',
});
