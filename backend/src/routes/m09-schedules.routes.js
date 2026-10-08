import { Router } from 'express';
import { protect, authorize } from '../middleware/auth.js';
import { ROLES, STAFF_ROLES } from '../constants/enums.js';
import * as ctrl from '../controllers/m09-schedules.controller.js';

/**
 * MODULE 9: Schedule Viewing  -  mounted at /api/schedules
 */
const router = Router();

router.get('/_ping', (_req, res) => res.json({ module: 9, ok: true }));

// Req 31: Retrieve schedule
router.get('/me', protect, ctrl.getMySchedule);
router.get('/student/:studentId', protect, authorize(...STAFF_ROLES), ctrl.getStudentSchedule);

// Req 32: List courses in schedule
router.get('/me/courses', protect, ctrl.getScheduleCourses);
router.get('/student/:studentId/courses', protect, authorize(...STAFF_ROLES), ctrl.getScheduleCourses);

// Req 33: Specific course detail
router.get('/me/courses/:courseId', protect, ctrl.getCourseDetail);
router.get('/student/:studentId/courses/:courseId', protect, authorize(...STAFF_ROLES), ctrl.getCourseDetail);

// Req 49: Download/Print (Processed schedules only)
router.get('/me/download', protect, ctrl.downloadSchedule);
router.get('/student/:studentId/download', protect, authorize(...STAFF_ROLES), ctrl.downloadSchedule);

export default router;
