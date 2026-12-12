import { Router } from "express";
import {
  protect,
  authorize,
  requireActiveAdvisor,
  requireStudentType,
} from "../middleware/auth.js";
import { ROLES, STUDENT_TYPES } from "../constants/enums.js";
import {
  assignStudents,
  completeSwapRequest,
  createSwapRequest,
  createTemplate,
  getAvailableSwapRequests,
  getMyPreferences,
  getMySwapRequests,
  getStudentPreferences,
  getSwapDestinations,
  getTemplate,
  getTemplateOptions,
  listGroupStudents,
  listTemplates,
  saveMyPreferences,
  updateTemplate,
  withdrawSwapRequest,
} from "../controllers/m08-templates.controller.js";
import {
  createExtraHoursRequest,
  decideExtraHoursRequest,
  getExtraHoursOptions,
  getExtraHoursRequest,
  listExtraHoursRequests,
  listMyAdvisingStudents,
  withdrawExtraHoursRequest,
} from "../controllers/m08-extra-hours.controller.js";
import {
  listMySwapChains,
  acceptSwapChain,
  declineSwapChain,
  withdrawChainAccept,
} from "../controllers/m08-swap-chains.controller.js";
/**
 * MODULE 8: Schedule Templates & Preferences  -  mounted at /api/templates
 * Only the Module 8 owner edits this file (avoids merge conflicts).
 * Put the logic in controllers/m08-templates.controller.js
 *
 * Endpoints:
 *   28 GET  /api/templates/options?term=&major=&semester=&exclude=   terms + published offerings for the form   <- done
 *   28 GET  /api/templates?term=&search=&major=&semester=&status=   and   GET /api/templates/:id     <- done
 *   28 POST /api/templates                                                                            <- done
 *   29 PUT  /api/templates/:id                                                                        <- done
 *   30 GET   /api/templates/students?search=&major=&semester=&group=   normal students + their group          <- done
 *   30 PATCH /api/templates/:id/students { studentIds }   assign / reassign                                <- done
 *   34 GET   /api/templates/swap-destinations   (normal student) eligible groups for a whole-schedule swap    <- done
 *   57 GET   /api/templates/preferences/me   (advising student) my preferences + advising deadline          <- done
 *   57 PUT   /api/templates/preferences/me   submit / update them (until the advising deadline)             <- done
 *   58 GET   /api/templates/preferences/:studentId   (advisor / coordinator) an advising student's preferences <- done
 *   35 POST  /api/templates/swap-requests { desiredGroups: [templateId] }   (normal student) submit a swap request
 *   38 GET   /api/templates/swap-requests/me   my swap requests with their groups and statuses
 *   39 PATCH /api/templates/swap-requests/:id/withdraw   withdraw my open swap request
 *   36 GET   /api/templates/swap-requests/available   open requests I can accept (requester identity hidden)
 *   37 POST  /api/templates/swap-requests/:id/complete   accept one: both students exchange groups atomically
 *   83 GET   /api/templates/extra-hours/students   (advisor) my advising students
 *   83 GET   /api/templates/extra-hours/options/:studentId   (advisor) limits + courses for a request
 *   83 POST  /api/templates/extra-hours { studentId, courses: [courseId] }   (advisor) request extra hours
 *   96 PATCH /api/templates/extra-hours/:id/withdraw   (advisor) withdraw a pending request
 *   84-86 GET /api/templates/extra-hours?search=&advisor=&decision=&settlementOption=&settlementStatus=   list (advisor: own)
 *   84 GET   /api/templates/extra-hours/:id   details
 *   87 PATCH /api/templates/extra-hours/:id/decision { decision: approve|reject, note }   (coordinator)
 */

const router = Router();

router.get("/_ping", (_req, res) => res.json({ module: 8, ok: true }));

// Keep the fixed paths ('/_ping', '/options', '/students', '/swap-destinations', '/swap-requests/...', '/extra-hours/...', '/preferences/...') above '/:id', otherwise they would be
// read as a template id.
router.get(
  "/preferences/me",
  protect,
  requireStudentType(STUDENT_TYPES.ADVISING),
  getMyPreferences,
);
router.put(
  "/preferences/me",
  protect,
  requireStudentType(STUDENT_TYPES.ADVISING),
  saveMyPreferences,
);
router.get(
  "/preferences/:studentId",
  protect,
  authorize(ROLES.ADVISOR, ROLES.COORDINATOR, ROLES.ADMIN),
  requireActiveAdvisor,
  getStudentPreferences,
); // admin: read-only, on the student's page
const advisorOnly = [protect, authorize(ROLES.ADVISOR), requireActiveAdvisor];
const reviewers = [
  protect,
  authorize(ROLES.ADVISOR, ROLES.COORDINATOR),
  requireActiveAdvisor,
];
router.get("/extra-hours/students", ...advisorOnly, listMyAdvisingStudents);
router.get(
  "/extra-hours/options/:studentId",
  ...advisorOnly,
  getExtraHoursOptions,
);
router.get("/extra-hours", ...reviewers, listExtraHoursRequests);
router.post("/extra-hours", ...advisorOnly, createExtraHoursRequest);
router.get("/extra-hours/:id", ...reviewers, getExtraHoursRequest);
router.patch(
  "/extra-hours/:id/withdraw",
  ...advisorOnly,
  withdrawExtraHoursRequest,
);
router.patch(
  "/extra-hours/:id/decision",
  protect,
  authorize(ROLES.COORDINATOR),
  decideExtraHoursRequest,
);
router.get(
  "/swap-destinations",
  protect,
  requireStudentType(STUDENT_TYPES.NORMAL),
  getSwapDestinations,
);
router.get(
  "/swap-requests/me",
  protect,
  requireStudentType(STUDENT_TYPES.NORMAL),
  getMySwapRequests,
);
router.get(
  "/swap-requests/available",
  protect,
  requireStudentType(STUDENT_TYPES.NORMAL),
  getAvailableSwapRequests,
);
router.post(
  "/swap-requests/:id/complete",
  protect,
  requireStudentType(STUDENT_TYPES.NORMAL),
  completeSwapRequest,
);
router.post(
  "/swap-requests",
  protect,
  requireStudentType(STUDENT_TYPES.NORMAL),
  createSwapRequest,
);
router.patch(
  "/swap-requests/:id/withdraw",
  protect,
  requireStudentType(STUDENT_TYPES.NORMAL),
  withdrawSwapRequest,
);
router.get(
  "/swap-chains/mine",
  protect,
  requireStudentType(STUDENT_TYPES.NORMAL),
  listMySwapChains,
);
router.post(
  "/swap-chains/:key/accept",
  protect,
  requireStudentType(STUDENT_TYPES.NORMAL),
  acceptSwapChain,
);
router.post(
  "/swap-chains/:key/withdraw-accept",
  protect,
  requireStudentType(STUDENT_TYPES.NORMAL),
  withdrawChainAccept,
);
router.post(
  "/swap-chains/:key/decline",
  protect,
  requireStudentType(STUDENT_TYPES.NORMAL),
  declineSwapChain,
);
router.get(
  "/options",
  protect,
  authorize(ROLES.COORDINATOR),
  getTemplateOptions,
);
router.get(
  "/students",
  protect,
  authorize(ROLES.COORDINATOR),
  listGroupStudents,
);
router.get("/", protect, authorize(ROLES.COORDINATOR), listTemplates);
router.post("/", protect, authorize(ROLES.COORDINATOR), createTemplate);
router.get("/:id", protect, authorize(ROLES.COORDINATOR), getTemplate);
router.put("/:id", protect, authorize(ROLES.COORDINATOR), updateTemplate);
router.patch(
  "/:id/students",
  protect,
  authorize(ROLES.COORDINATOR),
  assignStudents,
);

export default router;
