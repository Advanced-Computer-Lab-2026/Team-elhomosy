import { Router } from 'express';
import { protect, authorize, requireActiveAdvisor } from '../middleware/auth.js';
import { ROLES } from '../constants/enums.js';
import { addOfficeHours, listOfficeHours, removeOfficeHour } from '../controllers/m11-appointments.controller.js';
import { listMeetings, getMeeting, saveMeetingNote, markMissed, startMeeting, getMeetingPlan, endMeeting, cancelMeetingByAdvisor } from '../controllers/m11-meetings.controller.js'; // slice 4 + redesign
import studentAppointments from './m11-student-appointments.routes.js'; // slice 2: the advising student's meetings
import coordinatorAppointments from './m11-appointments-coordinator.routes.js'; // slice 3: the coordinator's overview + Remind

/**
 * MODULE 11: Advising appointments  -  mounted at /api/appointments
 * Logic lives in controllers/m11-appointments.controller.js, rules in services/appointmentRules.js.
 *
 * Slice 1 (advisor office hours):
 *   POST   /api/appointments/office-hours   { days: [0-6], from: "10:00", to: "12:00", minutes: 20, startDate: "YYYY-MM-DD",
 *                                             until: "deadline" | "week" | "YYYY-MM-DD", place, dryRun }
 *                                           -> { created, skipped, dates, startDate, endDate, dryRun }
 *   GET    /api/appointments/office-hours?weekStart=YYYY-MM-DD
 *                                           -> { weekStart, weekEnd, items, total, counts, term, today, lastPlace }
 *   DELETE /api/appointments/office-hours/:id   (own, free, future time only)
 *
 * Slice 4 (the advisor's meetings; the Coordinator may read one):
 *   GET    /api/appointments/meetings?search=      -> { todayDay, today, upcoming, past, counts }
 *   GET    /api/appointments/meetings/:id          -> { meeting, brief }
 *   PATCH  /api/appointments/meetings/:id/note     { advisorNote, tickedPoints }
 *   PATCH  /api/appointments/meetings/:id/missed
 *
 * Advisor redesign (week calendar, meeting page, "meeting started"):
 *   PATCH  /api/appointments/meetings/:id/start    -> { meeting, brief }   (booked; early too)
 *   GET    /api/appointments/meetings/:id/plan     -> { draftCourses, canAdd, removals, removable, allowance, maxWithExtra, loadRule, ... }
 *   PATCH  /api/appointments/meetings/:id/end      { advisorNote, plan } -> { meeting, brief }   (met + note + plan)
 *   PATCH  /api/appointments/meetings/:id/cancel   -> { cancelled }   (before it starts; the student is notified)
 */
const router = Router();

router.get('/_ping', (_req, res) => res.json({ module: 11, ok: true }));

// requireActiveAdvisor: an advisor removed from the advising system (req 12) loses advisor features.
const advisor = [protect, authorize(ROLES.ADVISOR), requireActiveAdvisor];

router.post('/office-hours', ...advisor, addOfficeHours);
router.get('/office-hours', ...advisor, listOfficeHours);
router.delete('/office-hours/:id', ...advisor, removeOfficeHour);
router.get('/meetings', ...advisor, listMeetings);
router.get('/meetings/:id', protect, authorize(ROLES.ADVISOR, ROLES.COORDINATOR), getMeeting);
router.patch('/meetings/:id/note', ...advisor, saveMeetingNote);
router.patch('/meetings/:id/missed', ...advisor, markMissed);
router.patch('/meetings/:id/start', ...advisor, startMeeting);
router.get('/meetings/:id/plan', protect, authorize(ROLES.ADVISOR, ROLES.COORDINATOR), getMeetingPlan);
router.patch('/meetings/:id/end', ...advisor, endMeeting);
router.patch('/meetings/:id/cancel', ...advisor, cancelMeetingByAdvisor);
router.use(studentAppointments);
router.use(coordinatorAppointments);

export default router;
