import api from '../../api/client';

/**
 * MODULE 9 (reqs 65-68): the Coordinator's mandatory-course removal requests.
 * API calls and display helpers for the list and details pages. Lists return { items, total, page, limit, term }.
 */

/** Reqs 65-67. queryString from useUrlFilters; the page turns the from/to dates into local day bounds. */
export async function fetchRemovalRequests(queryString) {
  const { data } = await api.get(`/schedules/removal-requests?${queryString}`);
  return data;
}

/** Req 67: { advisors: [{ _id, fullName }] } (Advisors with a request in the current term). */
export async function fetchRemovalFilterOptions() {
  const { data } = await api.get('/schedules/removal-requests/filter-options');
  return data;
}

/** Req 68. Returns { request } (student, course, advisor, reviewer and the "why it's mandatory" block). */
export async function fetchRemovalRequest(id) {
  const { data } = await api.get(`/schedules/removal-requests/${id}`);
  return data;
}

/**
 * Req 69: decision = 'Approved' | 'Rejected', note required.
 * Returns { request, scheduleChange: { removedFrom: 'draft' | 'ready_for_review', courseCode } | null }.
 */
export async function decideRemovalRequest(id, decision, note) {
  const { data } = await api.patch(`/schedules/removal-requests/${id}/decision`, { decision, note });
  return data;
}

/** The longest response note the backend accepts. */
export const DECISION_NOTE_MAX = 1000;

/** Major as shown in the UI: "CS", "DMET", and "Undeclared" (stored as UNDECLARED). */
export const majorLabel = (m) => (m === 'UNDECLARED' ? 'Undeclared' : (m ?? '—'));

/** User.role -> "Coordinator", "Advisor", ... */
export const roleLabel = (r) => (r ? r.charAt(0).toUpperCase() + r.slice(1) : '');

/** Request statuses (stored as these labels; StatusBadge colours them via config/statusTones.js). */
export const REMOVAL_STATUSES = ['Pending', 'Approved', 'Rejected'];

/** Why the Advisor asks for the removal (MandatoryRemovalRequest.reasonType) -> readable label. */
export const REASON_TYPE_LABELS = {
  wrong_designation_makeup: 'Wrong designation (makeup eligibility)',
  deferral_over_157_hours: 'Deferral: over 157 hours',
  deferral_restricted_pair: 'Deferral: restricted course pair',
  other: 'Other reason',
};
export const reasonTypeLabel = (t) => REASON_TYPE_LABELS[t] ?? t;

/** "2026-10-28T..." -> "28 Oct 2026" ("—" when empty). */
export function formatDate(value) {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' , timeZone: 'Africa/Cairo' });
}

/** Same as formatDate plus the time: "28 Oct 2026, 10:15". */
export function formatDateTime(value) {
  if (!value) return '—';
  return new Date(value).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' , timeZone: 'Africa/Cairo' });
}
