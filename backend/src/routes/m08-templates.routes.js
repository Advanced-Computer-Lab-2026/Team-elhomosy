import { Router } from 'express';
import { protect, authorize } from '../middleware/auth.js';
import { ROLES } from '../constants/enums.js';
import {
  assignStudents, createTemplate, getTemplate, getTemplateOptions, listGroupStudents, listTemplates, updateTemplate,
} from '../controllers/m08-templates.controller.js';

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
 *   34 GET /api/templates/swap-destinations
 *   57 PUT /api/templates/preferences/me     58 GET /api/templates/preferences/:studentId
 */
const router = Router();

router.get('/_ping', (_req, res) => res.json({ module: 8, ok: true }));

// Keep the fixed paths ('/_ping', '/options', '/students') above '/:id', otherwise they would be read as a template id.
router.get('/options', protect, authorize(ROLES.COORDINATOR), getTemplateOptions);
router.get('/students', protect, authorize(ROLES.COORDINATOR), listGroupStudents);
router.get('/', protect, authorize(ROLES.COORDINATOR), listTemplates);
router.post('/', protect, authorize(ROLES.COORDINATOR), createTemplate);
router.get('/:id', protect, authorize(ROLES.COORDINATOR), getTemplate);
router.put('/:id', protect, authorize(ROLES.COORDINATOR), updateTemplate);
router.patch('/:id/students', protect, authorize(ROLES.COORDINATOR), assignStudents);

export default router;
