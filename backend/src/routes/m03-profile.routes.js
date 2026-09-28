import { Router } from 'express';
// import { protect, authorize } from '../middleware/auth.js';
// import { ROLES } from '../constants/enums.js';

/**
 * MODULE 3: Profile, Accounts & Wallet  -  mounted at /api/profile
 * Only the Module 3 owner edits this file (avoids merge conflicts).
 * Put the logic in controllers/m03-profile.controller.js
 *
 * Suggested endpoints (change them if you like, but tell the frontend person):
 *   4  GET   /api/profile                  -> my profile (role-dependent fields)
 *   15 GET   /api/profile/advisor          -> my assigned advisor (advising students)
 *   89 GET   /api/profile/wallet           -> balance + transactions
 *   10 PATCH /api/profile/users/:id/status { isActive } (admin)
 */
const router = Router();

router.get('/_ping', (_req, res) => res.json({ module: 3, ok: true }));

export default router;
