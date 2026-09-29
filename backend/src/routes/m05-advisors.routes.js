import { Router } from 'express';
import { protect, authorize, requireActiveAdvisor } from '../middleware/auth.js';
import { ROLES } from '../constants/enums.js';
import { listAdvisors, lookupAdvisor, addAdvisor, removeAdvisor, assignAdvisor } from '../controllers/m05-advisors.controller.js';

/**
 * MODULE 5: Advisor Management  -  mounted at /api/advisors
 * Only the Module 5 owner edits this file (avoids merge conflicts).
 * Logic lives in controllers/m05-advisors.controller.js
 *
 *      GET    /api/advisors?inSystem=&search=       -> advisors (Advisors page, Advisor filter)   <- done
 *   11 GET    /api/advisors/lookup?email=           -> advisor full name before confirming       <- done
 *   11 POST   /api/advisors                 { email }                                            <- done
 *   12 DELETE /api/advisors/:email                                                               <- done
 *   14 PATCH  /api/advisors/students/:id/advisor { advisorId, reason? }                           <- done
 *   50-52 GET /api/advisors/students?search=&advisor=&major=&reason=&status=&pendingType=
 *   53 GET    /api/advisors/students/:id
 */
const router = Router();

router.get('/_ping', (_req, res) => res.json({ module: 5, ok: true }));

// Keep '/_ping' and '/lookup' above '/:email'.
// requireActiveAdvisor: an advisor removed from the system (req 12) loses advisor features; coordinators pass through.
router.get('/', protect, authorize(ROLES.COORDINATOR, ROLES.ADVISOR), requireActiveAdvisor, listAdvisors);
router.get('/lookup', protect, authorize(ROLES.COORDINATOR), lookupAdvisor);
router.post('/', protect, authorize(ROLES.COORDINATOR), addAdvisor);
router.patch('/students/:id/advisor', protect, authorize(ROLES.COORDINATOR), assignAdvisor);
router.delete('/:email', protect, authorize(ROLES.COORDINATOR), removeAdvisor);

export default router;
