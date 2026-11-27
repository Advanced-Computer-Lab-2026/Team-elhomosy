// ------------------------------------------------------------------
// Shared constants. Use these everywhere (backend AND copy to frontend)
// instead of typing raw strings, so a typo can never break a filter.
// If you need a new value, add it here in a PR - don't hardcode it.
// ------------------------------------------------------------------

export const ROLES = Object.freeze({
  STUDENT: 'student',
  ADVISOR: 'advisor',
  COORDINATOR: 'coordinator',
  ADMIN: 'admin',
});
export const ROLE_VALUES = Object.values(ROLES);
export const STAFF_ROLES = [ROLES.ADVISOR, ROLES.COORDINATOR, ROLES.ADMIN];

// A student is either a Normal Student (standard group schedule) or an Advising Student.
export const STUDENT_TYPES = Object.freeze({ NORMAL: 'normal', ADVISING: 'advising' });
export const STUDENT_TYPE_VALUES = Object.values(STUDENT_TYPES);

export const EMAIL_DOMAINS = Object.freeze({
  STAFF: '@guc.edu.eg',
  STUDENT: '@student.guc.edu.eg',
});

// The spec says "XX-XXXX (e.g. 64-12345)" - the example has 5 digits, so accept 4 or 5.
export const STUDENT_ID_REGEX = /^\d{2}-\d{4,5}$/;

export const FACULTIES = ['MET'];
export const MAJORS = ['CS', 'DMET', 'UNDECLARED'];
export const ACADEMIC_STANDING = Object.freeze({ GOOD: 'good', PROBATION: 'probation' });
export const ACADEMIC_STANDING_VALUES = Object.values(ACADEMIC_STANDING);
export const ENROLLMENT_STATUS = ['active', 'inactive'];

// GUC GPA scale: 0.7 (best) .. 5.0 (worst). Probation = GPA >= 3.70 (req 59).
export const GPA_MIN = 0.7;
export const GPA_MAX = 5.0;
export const PROBATION_GPA = 3.7;

// Why a student is an Advising Student (req 59)
export const ADVISING_REASONS = Object.freeze({
  PROBATION: 'probation',
  MORE_THAN_TWO_FAILED: 'more_than_two_failed',
  UNATTENDED: 'unattended_courses',
  UNDECLARED_MAJOR: 'undeclared_major',
  TRANSFER: 'transfer',
});
export const ADVISING_REASON_VALUES = Object.values(ADVISING_REASONS);

// Scheduling workflow statuses (reqs 6, 50, 122). Values are the exact labels from the spec.
// IMPORTANT: status is DERIVED from completed actions - never let a user pick it in a form.
export const NORMAL_WORKFLOW_STATUSES = Object.freeze([
  'Schedule Assigned',
  'Swap Request Open',
  'Swap Completed',
  'Swap Withdrawn',
  'Swap Expired',
]);
export const ADVISING_WORKFLOW_STATUSES = Object.freeze([
  'Not Started',
  'Draft',
  'Ready for Student Review',
  'Change Request Pending',
  'Pending Approval',
  'Awaiting Payment Choice',
  'Deferred to Next Installment',
  'Ready to Process',
  'Processed',
  'Reopened',
]);
export const WORKFLOW_STATUS_VALUES = [...NORMAL_WORKFLOW_STATUSES, ...ADVISING_WORKFLOW_STATUSES];

// Request types used by the "pending-request type" filter (req 52). Real requests arrive in Sprint 2.
export const PENDING_REQUEST_TYPES = Object.freeze({
  SLOT_CHANGE: 'slot_change',
  EXTRA_HOURS: 'extra_hours',
  MANDATORY_REMOVAL: 'mandatory_removal',
  EXIT_EXAM: 'exit_exam',
  GRADUATION_PLAN: 'graduation_plan',
});
export const PENDING_REQUEST_TYPE_VALUES = Object.values(PENDING_REQUEST_TYPES);

export const SEASONS = ['Winter', 'Spring', 'Summer'];
// Transcript results also include makeups (req 55)
export const RESULT_SEASONS = ['Winter', 'Spring', 'Summer', 'First Makeup', 'Second Makeup'];

export const COURSE_TYPES = ['core', 'elective', 'huma'];
export const SLOT_TYPES = ['lecture', 'tutorial', 'lab'];

// GUC teaching week (Friday off)
export const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];

// Standard GUC slot times - use these so every module's calendar lines up.
export const GUC_SLOTS = Object.freeze([
  { slot: 1, start: '08:15', end: '09:45' },
  { slot: 2, start: '10:00', end: '11:30' },
  { slot: 3, start: '11:45', end: '13:15' },
  { slot: 4, start: '13:45', end: '15:15' },
  { slot: 5, start: '15:45', end: '17:15' },
]);

export const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/; // "HH:mm"

// The university's timezone: calendar events (req 116) and dates in emails use it.
export const UNIVERSITY_TIMEZONE = 'Africa/Cairo';

/**
 * Module 2: the FINAL list of in-app notification event names (Notification.type).
 * Send them with createNotification({ userId, title, message, type: NOTIFICATION_TYPES.X, link }) from utils/notify.js.
 * Who receives each one and which module sends it: docs/modules/m02-notifications.md
 * Req 117: students only get events about their own type and their own requests.
 */
export const NOTIFICATION_TYPES = Object.freeze({
  GENERAL: 'general',
  PASSWORD_CHANGED: 'password_changed', // req 2  (M2)  any user

  // Advisor (req 119)
  ADVISOR_ASSIGNED: 'advisor_assigned', // req 14 (M5)  advisor: an advising student was assigned to them
  SLOT_CHANGE_SUBMITTED: 'slot_change_submitted', // req 40 (M7)  advisor: their student submitted a slot-change request
  SLOT_CHANGE_WITHDRAWN: 'slot_change_withdrawn', // req 42 (M7)  advisor: their student withdrew it

  // Normal student (req 117)
  SCHEDULE_READY: 'schedule_ready', // req 30 (M8)  normal student: placed in a schedule group
  SWAP_REQUEST_OPEN: 'swap_request_open', // req 35 (M8)  normal student: their swap request is open
  SWAP_COMPLETED: 'swap_completed', // req 37 (M8)  both normal students of a completed swap

  // Advising student (req 117)
  SCHEDULE_READY_FOR_REVIEW: 'schedule_ready_for_review', // req 80 (M9)
  SLOT_CHANGE_DECIDED: 'slot_change_decided', // req 48 (M5)  approved or rejected
  SCHEDULE_PROCESSED: 'schedule_processed', // req 81 (M9)
  SCHEDULE_REOPENED: 'schedule_reopened', // req 82 (M9)
  EXTRA_HOURS_DECIDED: 'extra_hours_decided', // req 87 (M8)  approved or rejected
  EXTRA_HOURS_COURSE_REMOVED: 'extra_hours_course_removed', // reqs 87, 96, 102: a course of a rejected / withdrawn / refunded / cancelled extra-hours request left the schedule (advisor; student if they could see it)
  PAYMENT_COMPLETED: 'payment_completed', // req 91 (M3)
  DEFERRED_CHARGE_ADDED: 'deferred_charge_added', // req 92 (M3)
  REFUND_ISSUED: 'refund_issued', // req 102 (M4)  refund or cancelled deferred charge
  GRADUATION_PLAN_DECIDED: 'graduation_plan_decided', // req 113 (M4)  accepted or rejected
  EXIT_EXAM_DECIDED: 'exit_exam_decided', // req 109 (M10) approved or rejected
  PROBATION_WARNING: 'probation_warning', // req 118 (M2)  2 consecutive probation semesters (email too)
  MANDATORY_REMOVAL_DECIDED: 'mandatory_removal_decided', // req 69 (M9)  approved or rejected: tells the Advisor who asked

  // Coordinator (req 120)
  GRADUATION_PLAN_SUBMITTED: 'graduation_plan_submitted', // req 107 (M10)
  EXIT_EXAM_REQUESTED: 'exit_exam_requested', // req 108 (M10)
  MANDATORY_REMOVAL_REQUESTED: 'mandatory_removal_requested', // req 64 (M10)
  EXTRA_HOURS_REQUESTED: 'extra_hours_requested', // req 83 (M8)
  FINANCIAL_REVERSAL_REQUESTED: 'financial_reversal_requested', // req 120 (M3/M4) a refund or cancellation needs action

  // Advisor + Coordinator (req 121)
  ADVISING_DEADLINE_REMINDER: 'advising_deadline_reminder', // req 121 (M2)
});
export const NOTIFICATION_TYPE_VALUES = Object.values(NOTIFICATION_TYPES);

// Supported third-party calendars for req 116
export const CALENDAR_PROVIDERS = Object.freeze({ GOOGLE: 'google' });

export const GRADES = ['A+', 'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'F', 'FA'];
export const RECORD_STATUSES = ['passed', 'failed', 'unattended', 'in_progress'];

// Credit-hour allowance by semester (req 59)
export function standardAllowance(semester) {
  if (semester <= 2) return 34; // not specified in the sheet - confirm with your Product Manager
  if (semester <= 4) return 34;
  if (semester <= 6) return 30;
  if (semester === 7) return 28;
  return 24;
}
