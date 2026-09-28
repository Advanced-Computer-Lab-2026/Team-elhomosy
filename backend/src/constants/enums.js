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
