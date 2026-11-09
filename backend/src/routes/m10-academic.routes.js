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
  getAdvisingEligibility,
  createGraduationPlan,
  getGraduationPlan,
  setBachelorProject,
} from "../controllers/m10-academic.controller.js";
//import { createGraduationPlan } from "../controllers/graduationPlan.controller.js"; // wherever she really put it
const staff = [
  authorize(ROLES.ADVISOR, ROLES.COORDINATOR),
  requireActiveAdvisor,
];
const router = Router();
router.put("/:studentId/bachelor-project", ...staff, setBachelorProject);
router.get("/_ping", (_req, res) => res.json({ module: 10, ok: true }));

router.use(protect); // every other Module 10 route needs a login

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

router.get("/:studentId/graduation-plan", getGraduationPlan);

export default router;
