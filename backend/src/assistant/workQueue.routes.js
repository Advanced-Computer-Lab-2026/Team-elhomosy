import { Router } from 'express';
import { protect, authorize } from '../middleware/auth.js';
import { ROLES } from '../constants/enums.js';

/**
 * Staff work queue (mounted at /api/work-queue in routes/index.js). STUB: Person B owns this file after the skeleton
 * PR merges and builds it with services/workQueue/.
 */
const router = Router();

router.get('/', protect, authorize(ROLES.ADVISOR, ROLES.COORDINATOR, ROLES.ADMIN), (_req, res) => {
  res.status(501).json({ message: 'Work queue not built yet' });
});

export default router;
