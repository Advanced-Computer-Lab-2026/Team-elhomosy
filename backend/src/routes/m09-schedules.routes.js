import { Router } from 'express';
import { protect, authorize } from '../middleware/auth.js';
import { ROLES, STAFF_ROLES } from '../constants/enums.js';
import * as ctrl from '../controllers/m09-schedules.controller.js';
import { listRemovalRequests } from '../controllers/m09-removal-requests.controller.js';

/**
 * MODULE 9: Schedule Viewing  -  mounted at /api/schedules
 *
 * Mandatory-course removal requests (Coordinator only):
 *   65-66 GET /api/schedules/removal-requests?search=&page=&limit=   -> { items, total, page, limit, term }
 */
const router = Router();
const coordinator = [protect, authorize(ROLES.COORDINATOR)];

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

// Reqs 65-68: the Coordinator reviews mandatory-course removal requests
router.get('/removal-requests', ...coordinator, listRemovalRequests);

export default router;
