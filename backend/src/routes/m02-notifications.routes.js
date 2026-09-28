import { Router } from 'express';
// import { protect, authorize } from '../middleware/auth.js';
// import { ROLES } from '../constants/enums.js';

/**
 * MODULE 2: Email, OTP & Notifications  -  mounted at /api/notifications
 * Only the Module 2 owner edits this file (avoids merge conflicts).
 * Put the logic in controllers/m02-notifications.controller.js
 *
 * Suggested endpoints (change them if you like, but tell the frontend person):
 *   2  POST  /api/notifications/password/forgot  { email } -> email OTP (mount a separate router under /auth if you prefer)
 *   2  POST  /api/notifications/password/reset   { email, otp, newPassword }
 *   5  GET   /api/notifications                  -> my notifications
 *   5  PATCH /api/notifications/:id/read  and  PATCH /api/notifications/read-all
 *   13 advisor added/removed email -> implement templates in utils/email.js, called by Module 5
 */
const router = Router();

router.get('/_ping', (_req, res) => res.json({ module: 2, ok: true }));

export default router;
