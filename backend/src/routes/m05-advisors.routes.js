import { Router } from 'express';
import { protect, authorize, requireActiveAdvisor } from '../middleware/auth.js';
import { ROLES } from '../constants/enums.js';
import {
  listAdvisors,
  lookupAdvisor,
  addAdvisor,
  removeAdvisor,
  assignAdvisor,
  listAdvisingStudents,
  getAdvisingStudent,
} from '../controllers/m05-advisors.controller.js';
import {
  listSlotChangeRequests,
  slotChangeFilterOptions,
  getSlotChangeRequest,
  getSlotChangeAlternatives,
  decideSlotChangeRequest,
} from '../controllers/m05-slot-changes.controller.js';

/**
 * MODULE 5: Advisor Management  -  mounted at /api/advisors
 * Only the Module 5 owner edits this file (avoids merge conflicts).
 * Logic lives in controllers/m05-advisors.controller.js
 *
 *      GET    /api/advisors?inSystem=&search=       -> advisors (Advisors page, Advisor filter)
 *   11 GET    /api/advisors/lookup?email=           -> advisor full name before confirming
 *   11 POST   /api/advisors                 { email }
 *   12 DELETE /api/advisors/:email
 *   14 PATCH  /api/advisors/students/:id/advisor { advisorId, reason? }
 *   50-52 GET /api/advisors/students?search=&advisor=me,<id>,none&major=&reason=&status=&pendingType=&page=&limit=
 *   53 GET    /api/advisors/students/:id            -> { student, advisorHistory }
 *   43-45 GET /api/advisors/slot-change-requests?search=&status=&advisor=&course=&from=&to=&page=&limit=
 *   45 GET    /api/advisors/slot-change-requests/filter-options  -> { courses, advisors }
 *   46 GET    /api/advisors/slot-change-requests/:id  -> { request }
 *   47 GET    /api/advisors/slot-change-requests/:id/alternatives -> { current, alternatives, weekSessions }
 *   48 POST   /api/advisors/slot-change-requests/:id/decision  { decision: approve|reject, replacementGroupId?, responseNote? }
 */
const router = Router();

router.get('/_ping', (_req, res) => res.json({ module: 5, ok: true }));

// Advisors + coordinators. requireActiveAdvisor: an advisor removed from the system (req 12) loses
// advisor features; coordinators pass through.
const staff = [protect, authorize(ROLES.COORDINATOR, ROLES.ADVISOR), requireActiveAdvisor];
const coordinator = [protect, authorize(ROLES.COORDINATOR)];

// Keep '/_ping', '/lookup', '/students...' and '/slot-change-requests...' above '/:email'.
router.get('/', ...staff, listAdvisors);
router.get('/lookup', ...coordinator, lookupAdvisor);
router.post('/', ...coordinator, addAdvisor);
router.get('/students', ...staff, listAdvisingStudents);
// the Administrator reads it too (read-only): /students/:id shows an advising student with this same page
router.get('/students/:id', protect, authorize(ROLES.COORDINATOR, ROLES.ADVISOR, ROLES.ADMIN), requireActiveAdvisor, getAdvisingStudent);
router.patch('/students/:id/advisor', ...coordinator, assignAdvisor);
router.get('/slot-change-requests', ...staff, listSlotChangeRequests);
router.get('/slot-change-requests/filter-options', ...staff, slotChangeFilterOptions);
router.get('/slot-change-requests/:id', ...staff, getSlotChangeRequest);
router.get('/slot-change-requests/:id/alternatives', ...staff, getSlotChangeAlternatives);
router.post('/slot-change-requests/:id/decision', ...staff, decideSlotChangeRequest);
router.delete('/:email', ...coordinator, removeAdvisor);

export default router;
