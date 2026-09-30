import { Router } from 'express';
import { protect, authorize, requireActiveAdvisor } from '../middleware/auth.js';
import { ROLES } from '../constants/enums.js';
import { getHistory } from '../controllers/m10-academic.controller.js';

/**
 * MODULE 10: Academic History & Transcripts  -  mounted at /api/academic
 * Only the Module 10 owner edits this file (avoids merge conflicts).
 * Logic lives in controllers/m10-academic.controller.js
 *
 * :studentId = "me" for an advising student (their own data only), or the student's _id for staff.
 *   54 GET /api/academic/:studentId/history                                        <- done
 *   55 GET /api/academic/:studentId/transcript?year=2025/2026
 *   56 PDF download: built in the frontend from the transcript response
 *   61 GET /api/academic/:studentId/mandatory-candidates   (advisor, coordinator)
 * Admins and normal students get 403 on every endpoint.
 */
const router = Router();

router.get('/_ping', (_req, res) => res.json({ module: 10, ok: true }));

router.use(protect); // every other Module 10 route needs a login

// requireActiveAdvisor: an advisor removed from the advising system (req 12) is blocked; others pass through.
const viewers = [authorize(ROLES.STUDENT, ROLES.ADVISOR, ROLES.COORDINATOR), requireActiveAdvisor];

router.get('/:studentId/history', ...viewers, getHistory); // req 54

export default router;
