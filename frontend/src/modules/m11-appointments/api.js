import api from '../../api/client';

/**
 * MODULE 11: every call to the appointments API lives in this file, so the pages never write URLs themselves.
 */

/** One GUC week (Saturday to Thursday) of the advisor's office hours. weekStart: "YYYY-MM-DD" or empty (this week).
 *  Returns { weekStart, weekEnd, items, total, counts: { total, booked, free, past }, term, today, lastPlace }. */
export async function fetchOfficeHours(weekStart, signal) {
  const { data } = await api.get('/appointments/office-hours', { params: weekStart ? { weekStart } : {}, signal });
  return data;
}

/** Adds office hours (dryRun: true only counts them). body: { days, from, to, minutes, startDate, until, place, dryRun }.
 *  Returns { created, skipped, dates, startDate, endDate, dryRun }. */
export async function addOfficeHours(body, signal) {
  const { data } = await api.post('/appointments/office-hours', body, { signal });
  return data;
}

/** Removes one free, future office-hour time. */
export async function removeOfficeHour(id) {
  const { data } = await api.delete(`/appointments/office-hours/${id}`);
  return data;
}
