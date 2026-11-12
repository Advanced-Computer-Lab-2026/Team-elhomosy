import api from '../../api/client';

/**
 * MODULE 2: every call to the password-reset and notifications API lives in this file,
 * so the pages never write URLs themselves.
 */

// ---- Req 2: reset password with a one-time password (no login needed)

/** Emails a 6-digit code. Returns { message, expiresInMinutes, resendInSeconds }. */
export async function requestOtp(email) {
  const { data } = await api.post('/notifications/password/forgot', { email });
  return data;
}

/** Checks the code without using it up. Throws with the server's message when it's wrong or expired. */
export async function verifyOtp(email, otp) {
  const { data } = await api.post('/notifications/password/verify', { email, otp });
  return data;
}

/** Sets the new password. Returns { message }. */
export async function resetPassword(email, otp, newPassword) {
  const { data } = await api.post('/notifications/password/reset', { email, otp, newPassword });
  return data;
}

// ---- Req 5: my in-app notifications

/**
 * `queryString` comes straight from useUrlFilters, e.g. "status=unread&page=1&limit=20".
 * Returns { items, total, page, limit, unreadCount }.
 */
export async function fetchNotifications(queryString = '') {
  const { data } = await api.get(`/notifications?${queryString}`);
  return data;
}

export async function markNotificationRead(id) {
  const { data } = await api.patch(`/notifications/${id}/read`);
  return data.notification;
}

/** Returns how many were marked. */
export async function markAllNotificationsRead() {
  const { data } = await api.patch('/notifications/read-all');
  return data.updated;
}

// ---- Req 116: calendar sync (students)

/** Returns { configured, provider, timeZone, connection | null, schedule: { processed, term, sessions, changedSinceSync } }. */
export async function fetchCalendarStatus() {
  const { data } = await api.get('/notifications/calendar');
  return data;
}

/** Returns Google's consent-page URL; the page then sends the browser there. */
export async function getGoogleConnectUrl() {
  const { data } = await api.get('/notifications/calendar/google/connect');
  return data.url;
}

/** Returns { connection, created }. */
export async function syncCalendar() {
  const { data } = await api.post('/notifications/calendar/sync');
  return data;
}

/** Returns how many events were removed from the calendar. */
export async function disconnectCalendar({ keepEvents = false } = {}) {
  const { data } = await api.delete(`/notifications/calendar${keepEvents ? '?keepEvents=true' : ''}`);
  return data.removed;
}

// ---- Req 118: probation warning emails (staff)

/** `queryString` from useUrlFilters (search, warning, page). Returns { items, total, page, limit, term, summary }. */
export async function fetchProbationWarnings(queryString = '') {
  const { data } = await api.get(`/notifications/probation-warnings?${queryString}`);
  return data;
}

/** Coordinator: sends every warning that is due. Returns { term, sent, failed, alreadySent }. */
export async function runProbationWarnings() {
  const { data } = await api.post('/notifications/probation-warnings/run');
  return data;
}

/** Coordinator: sends (again) one student's warning. Returns the updated row. */
export async function sendProbationWarning(studentId) {
  const { data } = await api.post(`/notifications/probation-warnings/${studentId}/send`);
  return data.item;
}

// ---- Reqs 114, 115: an advising student's accepted graduation plan and exit-exam requests

/** Returns the ACCEPTED plan { terms, totalCourses, totalHours, advisor, coordinatorNotes, ... } or null. */
export async function fetchMyGraduationPlan() {
  const { data } = await api.get('/notifications/my-graduation-plan');
  return data.plan;
}

/** Returns my exit-exam requests, newest first: [{ course, status, reason, coordinatorNotes, decidedAt, ... }]. */
export async function fetchMyExitExams() {
  const { data } = await api.get('/notifications/my-exit-exams');
  return data.items;
}

// ---- Req 121: advising deadline reminders (advisor, coordinator)

/** `queryString` from useUrlFilters (search, status, page). Returns { items, total, page, limit, term, summary, lastReminder, nextReminder }. */
export async function fetchDeadlineReminders(queryString = '') {
  const { data } = await api.get(`/notifications/deadline-reminders?${queryString}`);
  return data;
}

/** Coordinator: reminds every advisor with open schedules now. Returns { openSchedules, advisors, coordinators, daysLeft }. */
export async function runDeadlineReminders() {
  const { data } = await api.post('/notifications/deadline-reminders/run');
  return data;
}
