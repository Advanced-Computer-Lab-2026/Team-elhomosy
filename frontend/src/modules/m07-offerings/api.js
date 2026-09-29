import api from '../../api/client';

/**
 * MODULE 7: every call to the offerings API lives in this file,
 * so the pages never write URLs themselves.
 */

/**
 * The list for the left panel.
 * `queryString` comes straight from useUrlFilters, e.g. "search=math&status=draft&page=1&limit=20".
 * Returns { items, total, page, limit, term }.
 */
export async function fetchOfferings(queryString = '') {
  const { data } = await api.get(`/offerings?${queryString}`);
  return data;
}

/** One offering with all its groups, for the right panel. */
export async function fetchOffering(id) {
  const { data } = await api.get(`/offerings/${id}`);
  return data.offering;
}