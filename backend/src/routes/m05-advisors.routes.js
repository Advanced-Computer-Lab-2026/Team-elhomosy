import { Router } from 'express';
// import { protect, authorize } from '../middleware/auth.js';
// import { ROLES } from '../constants/enums.js';

/**
 * MODULE 5: Advisor Management  -  mounted at /api/advisors
 * Only the Module 5 owner edits this file (avoids merge conflicts).
 * Put the logic in controllers/m05-advisors.controller.js
 *
 * Suggested endpoints (change them if you like, but tell the frontend person):
 *   11 GET    /api/advisors/lookup?email=   -> advisor full name (before confirming)
 *   11 POST   /api/advisors                 { email }
 *   12 DELETE /api/advisors/:email
 *      GET    /api/advisors                 -> advisors in the system (for dropdowns/filters)
 *   14 PATCH  /api/advisors/students/:id/advisor { advisorId }
 *   50-52 GET /api/advisors/students?search=&advisor=&major=&reason=&status=&pendingType=
 *   53 GET    /api/advisors/students/:id
 */
const router = Router();

router.get('/_ping', (_req, res) => res.json({ module: 5, ok: true }));

export default router;
