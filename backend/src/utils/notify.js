import { Notification } from '../models/Notification.js';
import { NOTIFICATION_TYPES, NOTIFICATION_TYPE_VALUES } from '../constants/enums.js';
import { isProd } from '../config/env.js';

export { NOTIFICATION_TYPES };

/**
 * Shared in-app notification helper (owned by Module 2).
 *   await createNotification({ userId, title: 'New advisor', message: '...', type: NOTIFICATION_TYPES.ADVISOR_ASSIGNED, link: '/profile' });
 * Optional: `details` (longer text shown when the user opens it) and `sender` (who it is from, e.g. 'Dr. Salma Farouk (Coordinator)').
 * `type` must be one of NOTIFICATION_TYPES (constants/enums.js). The full list: docs/modules/m02-notifications.md
 */
export function createNotification({ userId, title, message, type = NOTIFICATION_TYPES.GENERAL, link, details, sender }) {
  if (!isProd && !NOTIFICATION_TYPE_VALUES.includes(type)) {
    console.warn(`createNotification: unknown type "${type}". Use NOTIFICATION_TYPES from constants/enums.js.`);
  }
  return Notification.create({ user: userId, title, message, type, link, details, sender });
}
