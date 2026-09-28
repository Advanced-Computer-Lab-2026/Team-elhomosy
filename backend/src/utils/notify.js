import { Notification } from '../models/Notification.js';

/**
 * Shared in-app notification helper (owned by Module 2).
 *   await createNotification({ userId, title: 'New advisor', message: '...', type: 'advisor_assigned', link: '/profile' });
 */
export function createNotification({ userId, title, message, type = 'general', link }) {
  return Notification.create({ user: userId, title, message, type, link });
}
