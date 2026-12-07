import api from '../../api/client';

/**
 * MODULE 11, slice 2: the advising student's calls (kept apart from api.js so the slices don't collide).
 */

/** { advisor, upcoming, past, canBook, cannotBookReason, advisingDeadline, today, calendar: { connected } } */
export async function fetchMyAppointments(signal) {
  const { data } = await api.get('/appointments/my', { signal });
  return data;
}

/** month: "YYYY-MM". Returns { month, days: [{ date, slots: [{ _id, start, end }] }], advisingDeadline, today }. */
export async function fetchFreeSlots(month, signal) {
  const { data } = await api.get('/appointments/free-slots', { params: { month }, signal });
  return data;
}

/** Returns { appointment, when }. A 409 means the time was just taken (or the student already has a meeting). */
export async function bookMeeting({ slotId, topic, note }) {
  const { data } = await api.post('/appointments', { slotId, topic, note });
  return data;
}

/** Cancels the student's own booked meeting (until 2 hours before it). Returns { appointment }. */
export async function cancelMeeting(id) {
  const { data } = await api.patch(`/appointments/${id}/cancel`);
  return data;
}

/** Downloads the meeting as an .ics file (works with any calendar app). */
export async function downloadMeetingIcs(id, fileName = 'advising-meeting.ics') {
  const { data } = await api.get(`/appointments/${id}/ics`, { responseType: 'blob' });
  const url = URL.createObjectURL(data);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
