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

/** Req 63: set which mandatory courses are in the draft. Returns { schedule, credit }. */
export async function saveMandatoryCourses(studentId, courseIds, termId) {
  const { data } = await api.put(
    `/catalogue/advising-students/${studentId}/draft-schedule/mandatory`,
    termId ? { courseIds, termId } : { courseIds }
  );
  return data;
}

/** Req 71: add an eligible non-mandatory course to the draft. Returns { schedule, credit }. */
export async function addDraftCourse(studentId, courseId, termId) {
  const { data } = await api.post(
    `/catalogue/advising-students/${studentId}/draft-schedule/courses`,
    termId ? { courseId, termId } : { courseId }
  );
  return data;
}

/** Req 74: save the draft as it is (even if incomplete). Returns { schedule, savedAt, issues }. */
export async function saveDraftSchedule(studentId, termId) {
  const { data } = await api.post(
    `/catalogue/advising-students/${studentId}/draft-schedule/save`,
    termId ? { termId } : {}
  );
  return data;
}

/** Req 72: remove a non-mandatory course from the draft (its seats are given back). */
export async function removeDraftCourse(studentId, courseId, termId) {
  const { data } = await api.delete(
    `/catalogue/advising-students/${studentId}/draft-schedule/courses/${courseId}`,
    { params: termId ? { termId } : {} }
  );
  return data;
}