import { Router } from 'express';
 import { protect, authorize } from '../middleware/auth.js';
import { ROLES } from '../constants/enums.js';
import {
  createTerm,
  updateTerm,
  listTerms, 
} from '../controllers/m06-catalogue.controller.js';
/**
 * MODULE 6: Terms & Course Catalogue  -  mounted at /api/catalogue
 * Only the Module 6 owner edits this file (avoids merge conflicts).
 * Put the logic in controllers/m06-catalogue.controller.js
 *
 * Suggested endpoints (change them if you like, but tell the frontend person):
 *   16 POST  /api/catalogue/terms      17 PUT /api/catalogue/terms/:id     GET /api/catalogue/terms
 *   18 POST  /api/catalogue/courses    19 GET /api/catalogue/courses(/:id)
 *   20 PUT   /api/catalogue/courses/:id  21 DELETE /api/catalogue/courses/:id
 *   128 POST /api/catalogue/courses/import (CSV)
 */
const router = Router();

router.get('/_ping', (_req, res) => res.json({ module: 6, ok: true }));
router.get('/terms', protect, listTerms);
router.post('/terms', protect, authorize(ROLES.ADMIN), createTerm);
router.put('/terms/:id', protect, authorize(ROLES.ADMIN), updateTerm);
export default router;
