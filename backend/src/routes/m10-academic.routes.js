import { Router } from "express";
import {
  protect,
  authorize,
  requireActiveAdvisor,
} from "../middleware/auth.js";
import { ROLES } from "../constants/enums.js";
import {
  getHistory,
  getTranscript,
  getMandatoryCandidates,
  createMandatoryRemovalRequest,
  getAdvisingEligibility,
  createGraduationPlan,
  getGraduationPlan,
  setBachelorProject,
  removeBachelorProject,
  updateGraduationPlan,
  deleteGraduationPlan,
  submitGraduationPlan,
  getExitExam,
  createExitExamRequest,
  decideExitExamRequest,
} from "../controllers/m10-academic.controller.js";
import {
  decideGraduationPlan,
  getGraduationPlanFilterOptions,
  listSubmittedGraduationPlans,
  listExitExamRequests,
} from "../controllers/m10-graduation-plans.controller.js";
//import { createGraduationPlan } from "../controllers/graduationPlan.controller.js"; // wherever she really put it
const staff = [
  authorize(ROLES.ADVISOR, ROLES.COORDINATOR),
  requireActiveAdvisor,
];
const router = Router();
router.put("/:studentId/bachelor-project", protect, ...staff, setBachelorProject);
router.delete("/:studentId/bachelor-project", protect, ...staff, removeBachelorProject); // req 60: draft only
router.get("/_ping", (_req, res) => res.json({ module: 10, ok: true }));

router.use(protect); // every other Module 10 route needs a login

router.get(
  "/graduation-plans",
  ...staff,
  listSubmittedGraduationPlans,
); // reqs 110-112
router.get(
  "/graduation-plans/filter-options",
  authorize(ROLES.COORDINATOR),
  getGraduationPlanFilterOptions,
); // req 111
router.put(
  "/graduation-plans/:id/decision",
  authorize(ROLES.COORDINATOR),
  decideGraduationPlan,
); // req 113
router.get("/exit-exams", ...staff, listExitExamRequests); // reqs 108-109: the list, before any /:studentId route

const viewers = [
  authorize(ROLES.STUDENT, ROLES.ADVISOR, ROLES.COORDINATOR),
  requireActiveAdvisor,
];

router.get("/:studentId/history", ...viewers, getHistory); // req 54
router.get("/:studentId/transcript", ...viewers, getTranscript); // reqs 55, 56
router.get(
  "/:studentId/mandatory-candidates",
  ...staff,
  getMandatoryCandidates,
); // req 61
router.get(
  "/:studentId/eligibility",
  authorize(ROLES.ADVISOR, ROLES.COORDINATOR, ROLES.ADMIN),
  requireActiveAdvisor,
  getAdvisingEligibility,
); // req 59 (admin too)
router.post(
  "/:studentId/graduation-plan",
  authorize(ROLES.ADVISOR),
  requireActiveAdvisor,
  createGraduationPlan,
); // req 103
router.post(
  "/:studentId/mandatory-removal",
  authorize(ROLES.ADVISOR),
  requireActiveAdvisor,
  createMandatoryRemovalRequest,
); // req 64
router.put(
  "/:studentId/graduation-plan",
  authorize(ROLES.ADVISOR),
  requireActiveAdvisor,
  updateGraduationPlan,
); // req 104
router.delete(
  "/:studentId/graduation-plan",
  authorize(ROLES.ADVISOR),
  requireActiveAdvisor,
  deleteGraduationPlan,
); // req 105
router.get("/:studentId/graduation-plan", getGraduationPlan);
router.post(
  "/:studentId/graduation-plan/submit",
  authorize(ROLES.ADVISOR),
  requireActiveAdvisor,
  submitGraduationPlan,
); // req 107
router.get("/:studentId/exit-exam", ...staff, getExitExam); // reqs 108, 109
router.post(
  "/:studentId/exit-exam",
  authorize(ROLES.ADVISOR),
  requireActiveAdvisor,
  createExitExamRequest,
); // req 108
router.put(
  "/:studentId/exit-exam/:requestId/decision",
  authorize(ROLES.COORDINATOR),
  decideExitExamRequest,
); // req 109
export default router;
