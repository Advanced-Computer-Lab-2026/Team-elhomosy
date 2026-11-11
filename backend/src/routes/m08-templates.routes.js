import { Router } from 'express';
import { protect, authorize, requireActiveAdvisor, requireStudentType } from '../middleware/auth.js';
import { ROLES, STUDENT_TYPES } from '../constants/enums.js';
import {
  assignStudents, completeSwapRequest, createSwapRequest, createTemplate, getAvailableSwapRequests, getMyPreferences, getMySwapRequests, getStudentPreferences, getSwapDestinations, getTemplate, getTemplateOptions, listGroupStudents, listTemplates, saveMyPreferences, updateTemplate, withdrawSwapRequest,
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
 *   34 GET   /api/templates/swap-destinations   (normal student) eligible groups for a whole-schedule swap    <- done
 *   57 GET   /api/templates/preferences/me   (advising student) my preferences + advising deadline          <- done
 *   57 PUT   /api/templates/preferences/me   submit / update them (until the advising deadline)             <- done
 *   58 GET   /api/templates/preferences/:studentId   (advisor / coordinator) an advising student's preferences <- done
 *   35 POST  /api/templates/swap-requests { desiredGroups: [templateId] }   (normal student) submit a swap request
 *   38 GET   /api/templates/swap-requests/me   my swap requests with their groups and statuses
 *   39 PATCH /api/templates/swap-requests/:id/withdraw   withdraw my open swap request
 *   36 GET   /api/templates/swap-requests/available   open requests I can accept (requester identity hidden)
 *   37 POST  /api/templates/swap-requests/:id/complete   accept one: both students exchange groups atomically
 */
const router = Router();

router.get('/_ping', (_req, res) => res.json({ module: 8, ok: true }));

// Keep the fixed paths ('/_ping', '/options', '/students', '/swap-destinations', '/swap-requests/...', '/preferences/...') above '/:id', otherwise they would be
// read as a template id.
router.get('/preferences/me', protect, requireStudentType(STUDENT_TYPES.ADVISING), getMyPreferences);
router.put('/preferences/me', protect, requireStudentType(STUDENT_TYPES.ADVISING), saveMyPreferences);
router.get('/preferences/:studentId', protect, authorize(ROLES.ADVISOR, ROLES.COORDINATOR), requireActiveAdvisor, getStudentPreferences);
router.get('/swap-destinations', protect, requireStudentType(STUDENT_TYPES.NORMAL), getSwapDestinations);
router.get('/swap-requests/me', protect, requireStudentType(STUDENT_TYPES.NORMAL), getMySwapRequests);
router.get('/swap-requests/available', protect, requireStudentType(STUDENT_TYPES.NORMAL), getAvailableSwapRequests);
router.post('/swap-requests/:id/complete', protect, requireStudentType(STUDENT_TYPES.NORMAL), completeSwapRequest);
router.post('/swap-requests', protect, requireStudentType(STUDENT_TYPES.NORMAL), createSwapRequest);
router.patch('/swap-requests/:id/withdraw', protect, requireStudentType(STUDENT_TYPES.NORMAL), withdrawSwapRequest);
router.get('/options', protect, authorize(ROLES.COORDINATOR), getTemplateOptions);
router.get('/students', protect, authorize(ROLES.COORDINATOR), listGroupStudents);
router.get('/', protect, authorize(ROLES.COORDINATOR), listTemplates);
router.post('/', protect, authorize(ROLES.COORDINATOR), createTemplate);
router.get('/:id', protect, authorize(ROLES.COORDINATOR), getTemplate);
router.put('/:id', protect, authorize(ROLES.COORDINATOR), updateTemplate);
router.patch('/:id/students', protect, authorize(ROLES.COORDINATOR), assignStudents);

export default router;
