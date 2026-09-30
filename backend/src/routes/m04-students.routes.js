import { Router } from "express";
// import { protect, authorize } from '../middleware/auth.js';
// import { ROLES } from '../constants/enums.js';
import {
  getStudentsDirectory,
  getStudentById,
} from "../controllers/m04-students.controller.js";
/**
 * MODULE 4: Student Directory  -  mounted at /api/students
 * Only the Module 4 owner edits this file (avoids merge conflicts).
 * Put the logic in controllers/m04-students.controller.js
 *
 * Suggested endpoints (change them if you like, but tell the frontend person):
 *   6-8 GET /api/students?search=&studentType=&advisor=&major=&semester=&standing=&status=&blockingStep=&isActive=
 *   9   GET /api/students/:id
 */
const router = Router();
router.get("/", getStudentsDirectory);
router.get("/_ping", (_req, res) => res.json({ module: 4, ok: true }));
router.get("/:id", getStudentById);
export default router;
