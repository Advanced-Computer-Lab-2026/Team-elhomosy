import { Router } from 'express';
// import { protect, authorize } from '../middleware/auth.js';
// import { ROLES } from '../constants/enums.js';

/**
 * MODULE 10: Academic History & Transcripts  -  mounted at /api/academic
 * Only the Module 10 owner edits this file (avoids merge conflicts).
 * Put the logic in controllers/m10-academic.controller.js
 *
 * Suggested endpoints (change them if you like, but tell the frontend person):
 *   54 GET /api/academic/:studentId/history
 *   55 GET /api/academic/:studentId/transcript?year=2025/2026
 *   56 PDF download (frontend or backend)
 *   61 GET /api/academic/:studentId/mandatory-candidates
 */
const router = Router();

router.get('/_ping', (_req, res) => res.json({ module: 10, ok: true }));

export default router;
