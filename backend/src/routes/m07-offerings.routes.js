
// import { protect, authorize } from '../middleware/auth.js';
// import { ROLES } from '../constants/enums.js';

/**
 * MODULE 7: Course Offerings  -  mounted at /api/offerings
 * Only the Module 7 owner edits this file (avoids merge conflicts).
 * Put the logic in controllers/m07-offerings.controller.js
 *
 * Suggested endpoints (change them if you like, but tell the frontend person):
 *   22 POST /api/offerings              23 GET /api/offerings?term=  and GET /api/offerings/:id
 *   25 PUT  /api/offerings/:id  and PUT /api/offerings/:id/groups/:groupId
 *   26 DELETE /api/offerings/:id  and DELETE /api/offerings/:id/groups/:groupId
 *   27 PATCH /api/offerings/publish { termId, offeringIds, isPublished }
 */
import { Router } from 'express';
import { protect, authorize } from '../middleware/auth.js';
import { ROLES } from '../constants/enums.js';
import { listOfferings, getOffering } from '../controllers/m07-offerings.controller.js';

/**
 * MODULE 7: Course Offerings  -  mounted at /api/offerings
 * Only the Module 7 owner edits this file (avoids merge conflicts).
 * Put the logic in controllers/m07-offerings.controller.js
 *
 * Suggested endpoints (change them if you like, but tell the frontend person):
 *   23 GET /api/offerings?term=&status=&search=  and GET /api/offerings/:id      <- done
 *   22 POST /api/offerings
 *   25 PUT  /api/offerings/:id  and PUT /api/offerings/:id/groups/:groupId
 *   26 DELETE /api/offerings/:id  and DELETE /api/offerings/:id/groups/:groupId
 *   27 PATCH /api/offerings/publish { termId, offeringIds, isPublished }
 */
const router = Router();

router.get('/_ping', (_req, res) => res.json({ module: 7, ok: true }));

// Keep '/_ping' above '/:id', otherwise "_ping" would be read as an offering id.
router.get('/', protect, authorize(ROLES.ADMIN), listOfferings);
router.get('/:id', protect, authorize(ROLES.ADMIN), getOffering);

export default router;