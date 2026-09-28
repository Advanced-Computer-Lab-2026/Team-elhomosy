import { Router } from 'express';
// import { protect, authorize } from '../middleware/auth.js';
// import { ROLES } from '../constants/enums.js';

/**
 * MODULE 8: Schedule Templates & Preferences  -  mounted at /api/templates
 * Only the Module 8 owner edits this file (avoids merge conflicts).
 * Put the logic in controllers/m08-templates.controller.js
 *
 * Suggested endpoints (change them if you like, but tell the frontend person):
 *   28 POST /api/templates   29 PUT /api/templates/:id
 *   30 PATCH /api/templates/:id/students { studentIds }
 *   34 GET /api/templates/swap-destinations
 *   57 PUT /api/templates/preferences/me     58 GET /api/templates/preferences/:studentId
 */
const router = Router();

router.get('/_ping', (_req, res) => res.json({ module: 8, ok: true }));

export default router;
