import api from '../../api/client';

/**
 * MODULE 5: every call to the advisors API lives in this file, so the pages never write URLs themselves.
 * Lists return { items, total, page, limit } (see docs/UI_GUIDE.md section 4).
 */

/** Advisors (Advisors page, "Advisor" filter). params: { inSystem: 'true'|'false', search, page, limit } */
export async function fetchAdvisors(params) {
  const { data } = await api.get('/advisors', { params });
  return data;
}

/** Req 11: who owns this GUC email? Throws 400/404/409 with a readable message. Returns { advisor }. */
export async function lookupAdvisor(email) {
  const { data } = await api.get('/advisors/lookup', { params: { email } });
  return data;
}

/** Req 11 (+ req 13 email). */
export async function addAdvisor(email) {
  const { data } = await api.post('/advisors', { email });
  return data;
}

/** Req 12 (+ req 13 email). Returns { advisor, unassignedStudents }. */
export async function removeAdvisor(email) {
  const { data } = await api.delete(`/advisors/${encodeURIComponent(email)}`);
  return data;
}

/** Req 14. Returns { student }. */
export async function assignAdvisor(studentId, advisorId, reason) {
  const { data } = await api.patch(`/advisors/students/${studentId}/advisor`, { advisorId, ...(reason && { reason }) });
  return data;
}

/** Reqs 50-52. queryString comes from useUrlFilters (search, advisor, major, reason, status, pendingType, page, limit). */
export async function fetchAdvisingStudents(queryString) {
  const { data } = await api.get(`/advisors/students?${queryString}`);
  return data;
}

/** Req 53. Returns { student, advisorHistory }. */
export async function fetchAdvisingStudent(id) {
  const { data } = await api.get(`/advisors/students/${id}`);
  return data;
}

/** Reqs 43-45. queryString from useUrlFilters; the page turns the from/to dates into local day bounds. */
export async function fetchSlotChangeRequests(queryString) {
  const { data } = await api.get(`/advisors/slot-change-requests?${queryString}`);
  return data;
}

/** Req 45: { courses: [{ _id, code, name }], advisors: [{ _id, fullName }] } (advisors only for the Coordinator). */
export async function fetchSlotChangeFilterOptions() {
  const { data } = await api.get('/advisors/slot-change-requests/filter-options');
  return data;
}

/** Req 46. Returns { request }. */
export async function fetchSlotChangeRequest(id) {
  const { data } = await api.get(`/advisors/slot-change-requests/${id}`);
  return data;
}

/** Req 47: { slotType, course, current, alternatives: [{ ...group, remainingSeats, full, clashes, canChoose }], weekSessions }. */
export async function fetchSlotChangeAlternatives(id) {
  const { data } = await api.get(`/advisors/slot-change-requests/${id}/alternatives`);
  return data;
}

/** Req 48: decision 'approve' (with replacementGroupId) or 'reject', optional responseNote. Returns { request }. */
export async function decideSlotChange(id, { decision, replacementGroupId, responseNote }) {
  const { data } = await api.post(`/advisors/slot-change-requests/${id}/decision`, { decision, replacementGroupId, responseNote });
  return data;
}
