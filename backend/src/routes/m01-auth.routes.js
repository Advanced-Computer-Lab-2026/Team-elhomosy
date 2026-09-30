import { Router } from 'express';
import { login, logout, getCurrentUser } from '../controllers/m01-auth.controller.js';
import { protect } from '../middleware/auth.js';

/**
 * MODULE 1: Auth + App Shell  -  mounted at /api/auth
 * Only the Module 1 owner edits this file (avoids merge conflicts).
 */
const router = Router();

router.get('/_ping', (_req, res) => res.json({ module: 1, ok: true }));
router.post('/login', login);
router.post('/logout', logout);
router.get('/me', protect, getCurrentUser);

export default router;
