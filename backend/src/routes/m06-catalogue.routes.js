import { Router } from 'express';
import { importCourses } from '../controllers/m06-import.controller.js';
import { protect, authorize, requireActiveAdvisor } from '../middleware/auth.js';
import { ROLES } from '../constants/enums.js';
import {
  createTerm,
  updateTerm,
  listTerms,
  getCurrentTermInfo,
  listCourses,
  getCourse,
  createCourse,
  updateCourse,
  deleteCourse,
  getDraftSchedule,
  createDraftSchedule,
  setMandatoryCourses,
  addDraftCourse,
  removeDraftCourse,
  saveDraft,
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

// Courses (reqs 18-21): any logged-in user may read; only administrators may change.
router.get('/courses', protect, listCourses);
router.post('/courses/import', protect, authorize(ROLES.ADMIN), importCourses);
router.get('/courses/:id', protect, getCourse);
router.get('/terms/current', protect, getCurrentTermInfo);
router.post('/courses', protect, authorize(ROLES.ADMIN), createCourse);
router.put('/courses/:id', protect, authorize(ROLES.ADMIN), updateCourse);
router.delete('/courses/:id', protect, authorize(ROLES.ADMIN), deleteCourse);
// Advising draft schedule (req 62): advisors and coordinators only.
router.get(
  '/advising-students/:studentId/draft-schedule',
  protect,
  authorize(ROLES.ADVISOR, ROLES.COORDINATOR),
  requireActiveAdvisor,
  getDraftSchedule
);
router.post(
  '/advising-students/:studentId/draft-schedule',
  protect,
  authorize(ROLES.ADVISOR, ROLES.COORDINATOR),
  requireActiveAdvisor,
  createDraftSchedule
);
// Req 63: choose which mandatory courses go into the draft
router.put(
  '/advising-students/:studentId/draft-schedule/mandatory',
  protect,
  authorize(ROLES.ADVISOR, ROLES.COORDINATOR),
  requireActiveAdvisor,
  setMandatoryCourses
);
// Req 71: add an eligible non-mandatory course to the draft
router.post(
  '/advising-students/:studentId/draft-schedule/courses',
  protect,
  authorize(ROLES.ADVISOR, ROLES.COORDINATOR),
  requireActiveAdvisor,
  addDraftCourse
);
// Req 72: remove a non-mandatory course from the draft (gives back its seats)
router.delete(
  '/advising-students/:studentId/draft-schedule/courses/:courseId',
  protect,
  authorize(ROLES.ADVISOR, ROLES.COORDINATOR),
  requireActiveAdvisor,
  removeDraftCourse
);
// Req 74: save an incomplete draft and continue later
router.post(
  '/advising-students/:studentId/draft-schedule/save',
  protect,
  authorize(ROLES.ADVISOR, ROLES.COORDINATOR),
  requireActiveAdvisor,
  saveDraft
);
 
export default router;
