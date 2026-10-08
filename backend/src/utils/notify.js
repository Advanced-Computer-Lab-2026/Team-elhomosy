import { Notification } from '../models/Notification.js';

/**
 * Shared in-app notification helper (owned by Module 2).
 *   await createNotification({ userId, title: 'New advisor', message: '...', type: 'advisor_assigned', link: '/profile' });
 * Optional: `details` (longer text shown when the user opens it) and `sender` (who it is from, e.g. 'Dr. Salma Farouk (Coordinator)').
 */
export function createNotification({ userId, title, message, type = 'general', link, details, sender }) {
  return Notification.create({ user: userId, title, message, type, link, details, sender });
}
