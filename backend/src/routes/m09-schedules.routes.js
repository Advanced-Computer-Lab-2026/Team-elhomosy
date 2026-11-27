import { Router } from 'express';
import { protect, authorize, requireActiveAdvisor } from '../middleware/auth.js';
import { ROLES, STAFF_ROLES } from '../constants/enums.js';
import * as ctrl from '../controllers/m09-schedules.controller.js';
import {
  listRemovalRequests,
  removalRequestFilterOptions,
  getRemovalRequest,
  decideRemovalRequest,
} from '../controllers/m09-removal-requests.controller.js';
import {
  listAdvisingSchedules,
  advisingScheduleFilterOptions,
  getAdvisingSchedule,
  markReady,
  processSchedule,
  reopenSchedule,
  backToDraft,
} from '../controllers/m09-advising-schedules.controller.js';

/**
 * MODULE 9: Schedule Viewing  -  mounted at /api/schedules
 *
 * Mandatory-course removal requests (Coordinator only):
 *   65-67 GET /api/schedules/removal-requests?search=&advisor=&status=&reasonType=&from=&to=&page=&limit=
 *         -> { items, total, page, limit, term }
 *   67    GET /api/schedules/removal-requests/filter-options   -> { advisors }
 *   68    GET /api/schedules/removal-requests/:id              -> { request }
 *   69    PATCH /api/schedules/removal-requests/:id/decision   { decision: Approved | Rejected, note }
 *         -> { request, scheduleChange }
 *
 * Advising schedules (Advisor: own advising students only; Coordinator: everyone):
 *         GET /api/schedules/advising-schedules?search=&status=&advisor=&major=&page=&limit=
 *         -> { items, total, page, limit, term }
 *         GET /api/schedules/advising-schedules/filter-options   -> { advisors }   (Coordinator's Advisor chip)
 *   79    GET /api/schedules/advising-schedules/:id              -> { schedule }   (with validation)
 *   80    POST /api/schedules/advising-schedules/:id/ready       -> { schedule }   (draft -> ready_for_review)
 *   81    POST /api/schedules/advising-schedules/:id/process     -> { schedule }   (ready_for_review -> processed)
 *   82    POST /api/schedules/advising-schedules/:id/reopen      { reason } -> { schedule }   (processed -> draft, version + 1)
 *         POST /api/schedules/advising-schedules/:id/back-to-draft { reason } -> { schedule } (ready -> draft, version + 1)
 */
const router = Router();
const coordinator = [protect, authorize(ROLES.COORDINATOR)];
// requireActiveAdvisor: an advisor removed from the advising system (req 12) loses access; coordinators pass through.
const schedulers = [protect, authorize(ROLES.ADVISOR, ROLES.COORDINATOR), requireActiveAdvisor];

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
router.get('/removal-requests', ...schedulers, listRemovalRequests); // an Advisor sees only their own requests
router.get('/removal-requests/filter-options', ...coordinator, removalRequestFilterOptions); // keep above '/removal-requests/:id'
router.get('/removal-requests/:id', ...schedulers, getRemovalRequest); // an Advisor: only their own
router.patch('/removal-requests/:id/decision', ...coordinator, decideRemovalRequest); // req 69

// Reqs 79-82: advising schedules and their lifecycle
router.get('/advising-schedules', ...schedulers, listAdvisingSchedules);
router.get('/advising-schedules/filter-options', ...schedulers, advisingScheduleFilterOptions); // keep above '/:id'
router.get('/advising-schedules/:id', ...schedulers, getAdvisingSchedule);
router.post('/advising-schedules/:id/ready', ...schedulers, markReady); // req 80
router.post('/advising-schedules/:id/process', ...schedulers, processSchedule); // req 81
router.post('/advising-schedules/:id/reopen', ...schedulers, reopenSchedule); // req 82
router.post('/advising-schedules/:id/back-to-draft', ...schedulers, backToDraft); // a Ready schedule back to a draft

export default router;
