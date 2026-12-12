import { Router } from 'express';
import { protect } from '../middleware/auth.js';
import { chat } from './chat.controller.js';
import { runDevTool } from './devRunner.controller.js';

/** "Hey Slotify" (mounted at /api/assistant in routes/index.js). Owner: Person A. */
const router = Router();

router.post('/chat', protect, chat); // any signed-in role
router.post('/dev/tools/:name', protect, runDevTool); // 404 unless ASSISTANT_DEV_TOOLS=true

export default router;
