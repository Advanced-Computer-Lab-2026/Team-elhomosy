import api from '../../api/client';

/**
 * MODULE 11, slice 3: the coordinator's calls (kept apart from api.js / studentApi.js so the slices don't collide).
 */

/** queryString: search, tab (all|not_met|booked|met), page, limit.
 *  Returns { items, total, page, limit, counts: { all, not_met, booked, met }, term, advisingDeadline }. */
export async function fetchAppointmentsOverview(queryString, signal) {
  const { data } = await api.get(`/appointments/overview?${queryString}`, { signal });
  return data;
}

/** Reminds the student (book a meeting) or, when they can't book, their advisor (add office hours).
 *  Returns { reminded: 'student' | 'advisor', to, lastRemindedAt }. 409 when already reminded today. */
export async function remindAboutMeeting(studentId) {
  const { data } = await api.post(`/appointments/remind/${studentId}`);
  return data;
}
