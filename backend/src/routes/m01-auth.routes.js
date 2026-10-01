import { Router } from "express";
import { protect } from "../middleware/auth.js"; // TEMP-LOCAL-ONLY
// import { protect, authorize } from '../middleware/auth.js';
// import { ROLES } from '../constants/enums.js';

/**
 * MODULE 1: Auth + App Shell  -  mounted at /api/auth
 * Only the Module 1 owner edits this file (avoids merge conflicts).
 * Put the logic in controllers/m01-auth.controller.js
 *
 * Suggested endpoints (change them if you like, but tell the frontend person):
 *   1  POST /api/auth/login   { email, password }  -> sets httpOnly cookie, returns user
 *   3  POST /api/auth/logout  -> clears cookie
 *      GET  /api/auth/me      -> current user (frontend calls this on page load)
 */
const router = Router();

router.get("/_ping", (_req, res) => res.json({ module: 1, ok: true }));

// TEMP-LOCAL-ONLY: Echo back the authenticated user decoded by the protect middleware
router.get("/me", protect, (req, res) => {
  res.json({ user: req.user });
});

export default router;
