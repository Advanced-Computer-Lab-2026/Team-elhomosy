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
