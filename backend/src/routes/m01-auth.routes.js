import { Router } from 'express';
import { login, logout, getCurrentUser, cardPreview } from '../controllers/m01-auth.controller.js';
import { listActivity, exportActivity } from '../controllers/m01-activity.controller.js';
import { pendingWork } from '../controllers/m01-dashboard.controller.js';
import { exportFinancialRecords, previewFinancialExport } from '../controllers/m01-exports.controller.js';
import { protect, authorize } from '../middleware/auth.js';
import { ROLES } from '../constants/enums.js';

/**
 * MODULE 1: Auth + App Shell  -  mounted at /api/auth
 * Sprint 2: Coordinator dashboard, activity history and exports live here too.
 * Only the Module 1 owner edits this file (avoids merge conflicts).
 *
 *   122     GET /api/auth/pending-work?search=&studentType=&status=&advisor=&requestType=&attention=&page=&limit=  (Coordinator)
 *   123-125 GET /api/auth/activity-history?student=&search=&action=&from=&to=&page=&limit=  (Coordinator, Administrator)
 *   126     GET /api/auth/activity-history/export?<same filters>  -> CSV  (Coordinator, Administrator)
 *   127     GET /api/auth/financial-records/export/preview?search=&status=&settlementOption=&date=&page=&limit=
 *           GET /api/auth/financial-records/export?<same filters>  -> CSV  (Coordinator, Administrator)
 */
const router = Router();

router.get('/_ping', (_req, res) => res.json({ module: 1, ok: true }));
router.post('/login', login);
router.post('/logout', logout);
router.get('/me', protect, getCurrentUser);
router.get('/card-preview', cardPreview); // public on purpose: only card type + major/role (see controller)
const staffDesk = [protect, authorize(ROLES.COORDINATOR, ROLES.ADMIN)];
router.get('/pending-work', protect, authorize(ROLES.COORDINATOR), pendingWork);
router.get('/activity-history', ...staffDesk, listActivity);
router.get('/activity-history/export', ...staffDesk, exportActivity);
router.get('/financial-records/export/preview', ...staffDesk, previewFinancialExport);
router.get('/financial-records/export', ...staffDesk, exportFinancialRecords);

export default router;