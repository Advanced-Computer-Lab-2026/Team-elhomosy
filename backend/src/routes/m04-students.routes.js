import { Router } from 'express';
import { protect, authorize } from '../middleware/auth.js';
import { ROLES } from '../constants/enums.js';
import { listStudents, filterOptions, getStudent } from '../controllers/m04-students.controller.js';
import { getFinancialRecord, listFinancialRecords } from '../controllers/m04-financial-records.controller.js';

/**
 * MODULE 4: Student Directory  -  mounted at /api/students
 * Only the Module 4 owner edits this file (avoids merge conflicts).
 * Student directory logic lives in controllers/m04-students.controller.js.
 * Financial record listing lives in controllers/m04-financial-records.controller.js.
 *
 *   6-8 GET /api/students?search=&type=&advisor=&major=&semester=&standing=&status=&blockingStep=&active=&reason=&pendingType=&page=&limit=
 *   8   GET /api/students/filter-options   -> advisors, blocking steps and semesters for the filter chips
 *   9   GET /api/students/:id              -> { student, advisorHistory }
 *  98-99 GET /api/students/financial-records?search=&status=&page=&limit= -> extra-hours records
 */
const router = Router();

// Reqs 6-9 belong to the Coordinator and the Administrator.
const directory = [protect, authorize(ROLES.COORDINATOR, ROLES.ADMIN)];

// Keep '/_ping' and '/filter-options' above '/:id'.
router.get('/_ping', (_req, res) => res.json({ module: 4, ok: true }));
router.get('/financial-records', ...directory, listFinancialRecords);
router.get('/financial-records/:id', ...directory, getFinancialRecord);
router.get('/', ...directory, listStudents);
router.get('/filter-options', ...directory, filterOptions);
router.get('/:id', ...directory, getStudent);

export default router;
