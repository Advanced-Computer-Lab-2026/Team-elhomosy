import { Router } from 'express';
import { protect, authorize, requireActiveAdvisor } from '../middleware/auth.js';
import { STAFF_ROLES } from '../constants/enums.js';
import { getMyWorkQueue } from './workQueue.controller.js';

/**
 * Hey Slotify work queues (Person B), mounted at /api/work-queue (the mount line is in routes/index.js).
 *   GET /api/work-queue?type=&priority=&limit=   -> what is waiting on me, most urgent first (staff only)
 * requireActiveAdvisor: an advisor removed from the advising system gets no queue (same rule as the advisor pages).
 */
const router = Router();

router.get('/_ping', (_req, res) => res.json({ module: 'work-queue', ok: true }));
router.get('/', protect, authorize(...STAFF_ROLES), requireActiveAdvisor, getMyWorkQueue);

export default router;
