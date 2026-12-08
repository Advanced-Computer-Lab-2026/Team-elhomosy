import { Router } from 'express';
import m01 from './m01-auth.routes.js';
import m02 from './m02-notifications.routes.js';
import m03 from './m03-profile.routes.js';
import m04 from './m04-students.routes.js';
import m05 from './m05-advisors.routes.js';
import m06 from './m06-catalogue.routes.js';
import m07 from './m07-offerings.routes.js';
import m08 from './m08-templates.routes.js';
import m09 from './m09-schedules.routes.js';
import m10 from './m10-academic.routes.js';
import m11 from './m11-appointments.routes.js';
import assistant from '../assistant/assistant.routes.js'; // "Hey Slotify" (Person A)
import workQueue from '../assistant/workQueue.routes.js'; // staff work queue (Person B)

// Every module is already mounted here, so nobody needs to edit this file.
const router = Router();

router.get('/health', (_req, res) => res.json({ ok: true, time: new Date().toISOString() }));

router.use('/auth', m01);
router.use('/notifications', m02);
router.use('/profile', m03);
router.use('/students', m04);
router.use('/advisors', m05);
router.use('/catalogue', m06);
router.use('/offerings', m07);
router.use('/templates', m08);
router.use('/schedules', m09);
router.use('/academic', m10);
router.use('/appointments', m11);
router.use('/assistant', assistant);
router.use('/work-queue', workQueue);

export default router;
