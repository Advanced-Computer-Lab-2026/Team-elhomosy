import { ADVISING_REASON_LABELS, PENDING_REQUEST_TYPE_LABELS } from '../../constants/enums';

/** Staff GUC emails end with this (same rule as the backend). */
export const STAFF_DOMAIN = '@guc.edu.eg';

/** "2026-09-28T..." -> "28 Sep 2026" ("—" when empty). */
export function formatDate(value) {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Same as formatDate plus the time, for "last update" columns. */
export function formatDateTime(value) {
  if (!value) return '—';
  return new Date(value).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export const reasonLabel = (r) => ADVISING_REASON_LABELS[r] ?? r;
export const pendingTypeLabel = (t) => PENDING_REQUEST_TYPE_LABELS[t] ?? t;

/** Major as shown in the UI: "CS", "DMET", and "Undeclared" (stored as UNDECLARED). */
export const majorLabel = (m) => (m === 'UNDECLARED' ? 'Undeclared' : m);

/** History action -> what the details page shows. */
export const ASSIGNMENT_ACTION_LABELS = { assigned: 'Assigned', reassigned: 'Reassigned', unassigned: 'Unassigned' };
