import api from '../../api/client.js';

/** List: returns { items, total, page, limit }. params = { search, major, type, semester, season, page, limit } */
export async function fetchCourses(params) {
  const { data } = await api.get('/catalogue/courses', { params });
  return data;
}

export async function fetchCourse(id) {
  const { data } = await api.get(`/catalogue/courses/${id}`);
  return data.course;
}

export async function createCourse(payload) {
  const { data } = await api.post('/catalogue/courses', payload);
  return data.course;
}

export async function updateCourse(id, payload) {
  const { data } = await api.put(`/catalogue/courses/${id}`, payload);
  return data.course;
}

export async function deleteCourse(id) {
  const { data } = await api.delete(`/catalogue/courses/${id}`);
  return data;
}

/** Every course code, for the prerequisite picker (the backend caps one page at 100). */
export async function fetchAllCourseCodes() {
  const codes = [];
  let page = 1;
  let total = 0;
  do {
    const data = await fetchCourses({ page, limit: 100 });
    if (data.items.length === 0) break;
    codes.push(...data.items.map((c) => c.code));
    total = data.total;
    page += 1;
  } while (codes.length < total && page <= 20);
  return codes;
}
/** Phase 1: check the CSV without saving anything. */
export async function previewCourseImport(csv) {
  const { data } = await api.post('/catalogue/courses/import', { csv, dryRun: true });
  return data;
}

/** Phase 2: really import (the server refuses if there are any errors). */
export async function importCourseCsv(csv) {
  const { data } = await api.post('/catalogue/courses/import', { csv, dryRun: false });
  return data;
}
