import api from '../../api/client.js';

/**
 * Advising draft schedule (req 62).
 * Returns { student, term, schedule, preferences, canCreate }.
 * termId is optional: without it the backend uses the current term.
 */
export async function fetchDraftSchedule(studentId, termId) {
  const { data } = await api.get(`/catalogue/advising-students/${studentId}/draft-schedule`, {
    params: termId ? { termId } : {},
  });
  return data;
}

/** Create the open draft. Returns { schedule, preferences }. */
export async function createDraftSchedule(studentId, termId) {
  const { data } = await api.post(
    `/catalogue/advising-students/${studentId}/draft-schedule`,
    termId ? { termId } : {}
  );
  return data;
}