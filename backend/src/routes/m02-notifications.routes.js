import { Router } from 'express';
import { protect, authorize, requireActiveAdvisor, requireStudentType } from '../middleware/auth.js';
import { ROLES, STUDENT_TYPES } from '../constants/enums.js';
import {
  forgotPassword,
  verifyOtp,
  resetPassword,
  listMyNotifications,
  unreadCount,
  markAsRead,
  markAllAsRead,
} from '../controllers/m02-notifications.controller.js';
import {
  getCalendarStatus,
  startGoogleConnect,
  googleCallback,
  syncMyCalendar,
  disconnectMyCalendar,
} from '../controllers/m02-calendar.controller.js';
import { listProbationWarnings, runProbationWarnings, sendProbationWarning } from '../controllers/m02-probation.controller.js';
import { getMyGraduationPlan, getMyExitExams } from '../controllers/m02-student-requests.controller.js';
import { listDeadlineReminders, runDeadlineReminders } from '../controllers/m02-deadline-reminders.controller.js';

/**
 * MODULE 2: Email, OTP & Notifications  -  mounted at /api/notifications
 * Only the Module 2 owner edits this file (avoids merge conflicts).
 *
 *   2   POST   /api/notifications/password/forgot   { email }                     public
 *   2   POST   /api/notifications/password/verify   { email, otp }                public
 *   2   POST   /api/notifications/password/reset    { email, otp, newPassword }   public
 *   5   GET    /api/notifications?status=unread&page=&limit=                      any logged-in user (own only)
 *   5   GET    /api/notifications/unread-count
 *   5   PATCH  /api/notifications/read-all
 *   5   PATCH  /api/notifications/:id/read
 *   13  advisor added/removed email: templates in utils/email.js, sent by Module 5
 *   116 GET    /api/notifications/calendar                                         student (own)
 *   116 GET    /api/notifications/calendar/google/connect   -> { url }             student
 *   116 GET    /api/notifications/calendar/google/callback  (Google redirects here, public, signed state)
 *   116 POST   /api/notifications/calendar/sync                                    student
 *   116 DELETE /api/notifications/calendar?keepEvents=true                         student
 *   117 notification event names: NOTIFICATION_TYPES in constants/enums.js, docs/modules/m02-notifications.md
 *   118 GET    /api/notifications/probation-warnings?search=&warning=sent,due,not_due   advisor, coordinator, admin
 *   118 POST   /api/notifications/probation-warnings/run                           coordinator
 *   118 POST   /api/notifications/probation-warnings/:id/send                      coordinator
 *       (the warning emails themselves are sent automatically: services/probationWarnings.js)
 *   114 GET    /api/notifications/my-graduation-plan                               advising student (own, accepted only)
 *   115 GET    /api/notifications/my-exit-exams                                    advising student (own)
 *   117 119 120 the events are sent by each module through services/notificationEvents.js
 *   121 GET    /api/notifications/deadline-reminders?search=&status=not_started,draft,ready_for_review   advisor (own), coordinator
 *   121 POST   /api/notifications/deadline-reminders/run                           coordinator (send reminders now)
 *       (the reminders themselves are sent automatically: services/deadlineReminders.js)
 */
const router = Router();

router.get('/_ping', (_req, res) => res.json({ module: 2, ok: true }));

// Password reset: the user is logged out, so these routes are public
router.post('/password/forgot', forgotPassword);
router.post('/password/verify', verifyOtp);
router.post('/password/reset', resetPassword);

// Req 116: calendar sync (students only, each on their own account)
const student = [protect, authorize(ROLES.STUDENT)];
router.get('/calendar/google/callback', googleCallback); // before any :id route; identity comes from the signed state
router.get('/calendar/google/connect', ...student, startGoogleConnect);
router.get('/calendar', ...student, getCalendarStatus);
router.post('/calendar/sync', ...student, syncMyCalendar);
router.delete('/calendar', ...student, disconnectMyCalendar);

// Req 118: probation warning emails
router.get(
  '/probation-warnings',
  protect,
  authorize(ROLES.ADVISOR, ROLES.COORDINATOR, ROLES.ADMIN),
  requireActiveAdvisor,
  listProbationWarnings
);
router.post('/probation-warnings/run', protect, authorize(ROLES.COORDINATOR), runProbationWarnings);
router.post('/probation-warnings/:id/send', protect, authorize(ROLES.COORDINATOR), sendProbationWarning);

// Reqs 114, 115: an advising student's accepted graduation plan and exit-exam requests (read-only, own only)
const advisingStudent = [protect, requireStudentType(STUDENT_TYPES.ADVISING)];
router.get('/my-graduation-plan', ...advisingStudent, getMyGraduationPlan);
router.get('/my-exit-exams', ...advisingStudent, getMyExitExams);

// Req 121: reminders before the advising deadline
router.get('/deadline-reminders', protect, authorize(ROLES.ADVISOR, ROLES.COORDINATOR), requireActiveAdvisor, listDeadlineReminders);
router.post('/deadline-reminders/run', protect, authorize(ROLES.COORDINATOR), runDeadlineReminders);

// Notifications: every role has them, each user sees only their own
router.get('/', protect, listMyNotifications);
router.get('/unread-count', protect, unreadCount);
router.patch('/read-all', protect, markAllAsRead);
router.patch('/:id/read', protect, markAsRead);

export default router;
