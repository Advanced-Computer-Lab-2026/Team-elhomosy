import api from '../../api/client';

/**
 * MODULE 4: every call to the students API lives in this file, so the pages never write URLs themselves.
 * Lists return { items, total, page, limit } (see docs/UI_GUIDE.md section 4).
 */

/** Reqs 6-8. queryString comes from useUrlFilters (search, type, advisor, major, semester, standing, status, ...). */
export async function fetchStudents(queryString) {
  const { data } = await api.get(`/students?${queryString}`);
  return data;
}

/** Req 8: { advisors: [{ _id, fullName }], blockingSteps: [string], semesters: [number] } for the filter chips. */
export async function fetchStudentFilterOptions() {
  const { data } = await api.get('/students/filter-options');
  return data;
}

/** Req 9. Returns { student, advisorHistory }. */
export async function fetchStudent(id) {
  const { data } = await api.get(`/students/${id}`);
  return data;
}

/** Req 31 (Module 9's API): the student's current-term schedule, or null when there is none. */
export async function fetchStudentSchedule(id) {
  const { data } = await api.get(`/schedules/student/${id}`);
  return data.data ?? null;
}
