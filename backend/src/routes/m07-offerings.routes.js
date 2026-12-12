import { Router } from 'express';
import { protect, authorize } from '../middleware/auth.js';
import { ROLES } from '../constants/enums.js';
import {
  listOfferings,
  listTerms,
  listAvailableCourses,
  getOffering,
  createOffering,
  validateNewOffering,
  addGroup,
  addGroups,
  updateGroup,
  updateOffering,
  deleteGroup,
  deleteOffering,
  setPublished,
  copyPreview,
  copyOfferings,
  getForecast,
} from '../controllers/m07-offerings.controller.js';
import { getMySlotChanges, createSlotChangeRequest, withdrawSlotChangeRequest } from '../controllers/m07-slot-change-requests.controller.js';
import { listDrafts, getDraft, listCourseGroups, setCourseGroups } from '../controllers/m07-draft-groups.controller.js';
import { getAutoArrangeOptions, applyAutoArrange } from '../controllers/m07-auto-arrange.controller.js';

/**
 * MODULE 7: Course Offerings  -  mounted at /api/offerings
 * Only the Module 7 owner edits this file (avoids merge conflicts).
 * Put the logic in controllers/m07-offerings.controller.js
 *
 * Suggested endpoints (change them if you like, but tell the frontend person):
 *   23 GET /api/offerings?term=&status=&search=  and GET /api/offerings/:id      <- done
 *   23 GET /api/offerings/terms (term picker)                                  <- done
 *   22 GET /api/offerings/available-courses (course picker)  <- done
 *   22 POST /api/offerings (creates a draft offering, no groups yet)  <- done
 *   22 POST /api/offerings/:id/groups  (add a group)                  <- done
 *   22 POST /api/offerings/:id/groups/bulk  (add several at once)     <- done
 *   25 PUT  /api/offerings/:id  and PUT /api/offerings/:id/groups/:groupId  <- done
 *   26 DELETE /api/offerings/:id  and DELETE /api/offerings/:id/groups/:groupId  <- done
 *   27 PATCH /api/offerings/publish { offeringIds, isPublished }      <- done
 *   24 GET /api/offerings/copy-preview?from=&to=  and POST /api/offerings/copy (copy a previous term)
 *   Demand Forecast: GET /api/offerings/forecast?term=  (expected students vs seats); the list and the detail also carry `outlook`
 */
const router = Router();

router.get('/_ping', (_req, res) => res.json({ module: 7, ok: true }));

// Keep '/_ping', '/available-courses' and '/terms' above '/:id', otherwise they would be read as an offering id.
router.get('/', protect, authorize(ROLES.ADMIN), listOfferings);
router.get('/available-courses', protect, authorize(ROLES.ADMIN), listAvailableCourses); // must stay above '/:id'
router.get('/terms', protect, authorize(ROLES.ADMIN), listTerms); // must stay above '/:id'
router.get('/copy-preview', protect, authorize(ROLES.ADMIN), copyPreview); // req 24, must stay above '/:id'
router.get('/forecast', protect, authorize(ROLES.ADMIN), getForecast); // Demand Forecast, must stay above '/:id'
router.post('/copy', protect, authorize(ROLES.ADMIN), copyOfferings); // req 24

// Sprint 2, reqs 75-78: groups in an advising student's DRAFT schedule (Advisor: own students; Coordinator: all).
// Must stay above '/:id'.
const SCHEDULERS = [ROLES.ADVISOR, ROLES.COORDINATOR];
router.get('/drafts', protect, authorize(...SCHEDULERS), listDrafts);
router.get('/drafts/:scheduleId', protect, authorize(...SCHEDULERS), getDraft);
router.get('/drafts/:scheduleId/courses/:courseId/groups', protect, authorize(...SCHEDULERS), listCourseGroups); // req 75
router.put('/drafts/:scheduleId/courses/:courseId/groups', protect, authorize(...SCHEDULERS), setCourseGroups); // reqs 76-78
router.get('/drafts/:scheduleId/auto-arrange', protect, authorize(...SCHEDULERS), getAutoArrangeOptions); // auto-arrange: best 3 weeks
router.post('/drafts/:scheduleId/auto-arrange/apply', protect, authorize(...SCHEDULERS), applyAutoArrange); // auto-arrange: apply one, all or nothing
// Sprint 2, reqs 40-42: an advising student's slot-change requests (view, send, withdraw). Must stay above '/:id'.
router.get('/my-slot-changes', protect, authorize(ROLES.STUDENT), getMySlotChanges); // req 41
router.post('/my-slot-changes', protect, authorize(ROLES.STUDENT), createSlotChangeRequest); // req 40
router.patch('/my-slot-changes/:requestId/withdraw', protect, authorize(ROLES.STUDENT), withdrawSlotChangeRequest); // req 42
router.get('/:id', protect, authorize(ROLES.ADMIN), getOffering);
router.post('/validate', protect, authorize(ROLES.ADMIN), validateNewOffering); // the New offering pop-up's check
router.post('/', protect, authorize(ROLES.ADMIN), createOffering);

// req 22 / 25 / 26: groups inside an offering
router.post('/:id/groups', protect, authorize(ROLES.ADMIN), addGroup);
router.post('/:id/groups/bulk', protect, authorize(ROLES.ADMIN), addGroups);
router.put('/:id/groups/:groupId', protect, authorize(ROLES.ADMIN), updateGroup);
router.delete('/:id/groups/:groupId', protect, authorize(ROLES.ADMIN), deleteGroup);

// req 27: bulk publish / unpublish ('/publish' is its own path, it is not an offering id)
router.patch('/publish', protect, authorize(ROLES.ADMIN), setPublished);

// req 25 / 26: the offering itself
router.put('/:id', protect, authorize(ROLES.ADMIN), updateOffering);
router.delete('/:id', protect, authorize(ROLES.ADMIN), deleteOffering);

export default router;