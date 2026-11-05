import { Router } from 'express';
import { login, logout, getCurrentUser, cardPreview } from '../controllers/m01-auth.controller.js';
import { listActivity } from '../controllers/m01-activity.controller.js';
import { protect, authorize } from '../middleware/auth.js';
import { ROLES } from '../constants/enums.js';

/**
 * MODULE 1: Auth + App Shell  -  mounted at /api/auth
 * Sprint 2: Coordinator dashboard, activity history and exports live here too.
 * Only the Module 1 owner edits this file (avoids merge conflicts).
 *
 *   123-125 GET /api/auth/activity-history?student=&search=&action=&from=&to=&page=&limit=  (Coordinator, Administrator)
 */
const router = Router();

router.get('/_ping', (_req, res) => res.json({ module: 1, ok: true }));
router.post('/login', login);
router.post('/logout', logout);
router.get('/me', protect, getCurrentUser);
router.get('/card-preview', cardPreview); // public on purpose: only card type + major/role (see controller)
router.get('/activity-history', protect, authorize(ROLES.COORDINATOR, ROLES.ADMIN), listActivity);

export default router;