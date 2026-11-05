import api from '../../api/client';

/**
 * MODULE 1 (Sprint 2): every call to the activity-history API lives here, so pages never write URLs themselves.
 * Reqs 123-125. queryString: search, action, from, to (ISO timestamps), student, page, limit.
 * Returns { items, total, page, limit }.
 */
export async function fetchActivityHistory(queryString) {
  const { data } = await api.get(`/auth/activity-history?${queryString}`);
  return data;
}
