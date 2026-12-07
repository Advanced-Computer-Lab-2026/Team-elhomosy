import { Router } from 'express';
import { protect, authorize, requireStudentType } from '../middleware/auth.js';
import { ROLES, STUDENT_TYPES } from '../constants/enums.js';
import { myAppointments, freeSlots, bookMeeting, cancelMyMeeting, meetingIcs } from '../controllers/m11-student-appointments.controller.js';

/**
 * MODULE 11, slice 2: the advising student's meetings. Mounted inside m11-appointments.routes.js (/api/appointments).
 *
 *   GET   /api/appointments/my                   -> { advisor, upcoming, past, canBook, cannotBookReason, advisingDeadline, today, calendar }
 *   GET   /api/appointments/free-slots?month=YYYY-MM -> { month, days: [{ date, slots: [{ _id, start, end }] }], advisingDeadline, today }
 *   POST  /api/appointments                      { slotId, topic: my_schedule|extra_hours|graduation_plan|other, note } -> 201 { appointment, when }
 *   PATCH /api/appointments/:id/cancel           -> { appointment }   (own booked meeting, until 2 hours before)
 *   GET   /api/appointments/:id/ics              -> text/calendar file (the student who booked it, or the advisor)
 */
const router = Router();

const advisingStudent = [protect, authorize(ROLES.STUDENT), requireStudentType(STUDENT_TYPES.ADVISING)];

router.get('/my', ...advisingStudent, myAppointments);
router.get('/free-slots', ...advisingStudent, freeSlots);
router.post('/', ...advisingStudent, bookMeeting);
router.patch('/:id/cancel', ...advisingStudent, cancelMyMeeting);
router.get('/:id/ics', protect, authorize(ROLES.STUDENT, ROLES.ADVISOR), meetingIcs);

export default router;
