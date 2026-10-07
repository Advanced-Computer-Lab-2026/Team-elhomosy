import { Router } from 'express';
import { protect } from '../middleware/auth.js';
import {
  forgotPassword,
  verifyOtp,
  resetPassword,
  listMyNotifications,
  unreadCount,
  markAsRead,
  markAllAsRead,
} from '../controllers/m02-notifications.controller.js';

/**
 * MODULE 2: Email, OTP & Notifications  -  mounted at /api/notifications
 * Only the Module 2 owner edits this file (avoids merge conflicts).
 *
 *   2  POST  /api/notifications/password/forgot   { email }                     public
 *   2  POST  /api/notifications/password/verify   { email, otp }                public
 *   2  POST  /api/notifications/password/reset    { email, otp, newPassword }   public
 *   5  GET   /api/notifications?status=unread&page=&limit=                      any logged-in user (own only)
 *   5  GET   /api/notifications/unread-count
 *   5  PATCH /api/notifications/read-all
 *   5  PATCH /api/notifications/:id/read
 *   13 advisor added/removed email: templates in utils/email.js, sent by Module 5
 */
const router = Router();

router.get('/_ping', (_req, res) => res.json({ module: 2, ok: true }));

// Password reset: the user is logged out, so these routes are public
router.post('/password/forgot', forgotPassword);
router.post('/password/verify', verifyOtp);
router.post('/password/reset', resetPassword);

// Notifications: every role has them, each user sees only their own
router.get('/', protect, listMyNotifications);
router.get('/unread-count', protect, unreadCount);
router.patch('/read-all', protect, markAllAsRead);
router.patch('/:id/read', protect, markAsRead);

export default router;
