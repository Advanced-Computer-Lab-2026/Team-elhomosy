import { ADVISING_REASON_LABELS, PENDING_REQUEST_TYPE_LABELS } from '../../constants/enums';

/** Staff GUC emails end with this (same rule as the backend). */
export const STAFF_DOMAIN = '@guc.edu.eg';

/** "2026-09-28T..." -> "28 Sep 2026" ("—" when empty). */
export function formatDate(value) {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' , timeZone: 'Africa/Cairo' });
}

/** Same as formatDate plus the time, for "last update" columns. */
export function formatDateTime(value) {
  if (!value) return '—';
  return new Date(value).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' , timeZone: 'Africa/Cairo' });
}

export const reasonLabel = (r) => ADVISING_REASON_LABELS[r] ?? r;
export const pendingTypeLabel = (t) => PENDING_REQUEST_TYPE_LABELS[t] ?? t;

/** Major as shown in the UI: "CS", "DMET", and "Undeclared" (stored as UNDECLARED). */
export const majorLabel = (m) => (m === 'UNDECLARED' ? 'Undeclared' : m);

/** History action -> what the details page shows. */
export const ASSIGNMENT_ACTION_LABELS = { assigned: 'Assigned', reassigned: 'Reassigned', unassigned: 'Unassigned' };

/** Slot change request statuses (stored lowercase) -> the labels StatusBadge colours (config/statusTones.js). */
export const SLOT_CHANGE_STATUS_LABELS = { pending: 'Pending', approved: 'Approved', rejected: 'Rejected', withdrawn: 'Withdrawn' };
export const slotStatusLabel = (s) => SLOT_CHANGE_STATUS_LABELS[s] ?? s;

/** lecture | tutorial | lab -> "Lecture" ... */
export const SLOT_TYPE_LABELS = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };
export const slotTypeLabel = (t) => SLOT_TYPE_LABELS[t] ?? t;

/** A group's short name, as students say it: lecture 1 -> "L1", tutorial 7 -> "T7", lab 2 -> "Lab2". */
const SLOT_PREFIX = { lecture: 'L', tutorial: 'T', lab: 'Lab' };
export const groupShort = (type, groupNumber) => {
  if (groupNumber == null || groupNumber === '') return '—';
  const n = String(groupNumber);
  return /^[A-Za-z]/.test(n) ? n : `${SLOT_PREFIX[type] ?? ''}${n}`;
};

/** A group's sessions as short text: "Mon 11:45-13:15 · C7.202, Wed 08:15-09:45 · H1". */
export const sessionsText = (group) =>
  (group?.sessions ?? []).map((s) => `${s.day.slice(0, 3)} ${s.startTime}–${s.endTime} · ${s.room}`).join(', ');
