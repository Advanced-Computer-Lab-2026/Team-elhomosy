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
