import { Router } from 'express';
// import { protect, authorize } from '../middleware/auth.js';
// import { ROLES } from '../constants/enums.js';

/**
 * MODULE 9: Schedule Viewing  -  mounted at /api/schedules
 * Only the Module 9 owner edits this file (avoids merge conflicts).
 * Put the logic in controllers/m09-schedules.controller.js
 *
 * Suggested endpoints (change them if you like, but tell the frontend person):
 *   31 GET /api/schedules/me   and  GET /api/schedules/student/:studentId
 *   32 GET /api/schedules/me/courses
 *   33 GET /api/schedules/me/courses/:courseId
 *   49 download/print -> mostly frontend (window.print / PDF)
 */
const router = Router();

router.get('/_ping', (_req, res) => res.json({ module: 9, ok: true }));

export default router;
