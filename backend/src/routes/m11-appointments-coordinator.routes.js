import { Router } from 'express';
import { protect, authorize } from '../middleware/auth.js';
import { ROLES } from '../constants/enums.js';
import { appointmentsOverview, remindAboutMeeting } from '../controllers/m11-appointments-coordinator.controller.js';

/**
 * MODULE 11, slice 3: the coordinator's Appointments page. Mounted inside m11-appointments.routes.js (/api/appointments).
 *
 *   GET  /api/appointments/overview?tab=all|not_met|booked|met&search=&page=&limit=10
 *        -> { items: [{ _id, student, advisor, status, date, lastRemindedAt, remindedToday }], total, page, limit,
 *             counts: { all, not_met, booked, met }, term, advisingDeadline }
 *   POST /api/appointments/remind/:studentId   -> { reminded: 'student' | 'advisor', to, lastRemindedAt }  (once a day)
 */
const router = Router();

const coordinator = [protect, authorize(ROLES.COORDINATOR)];

router.get('/overview', ...coordinator, appointmentsOverview);
router.post('/remind/:studentId', ...coordinator, remindAboutMeeting);

export default router;
