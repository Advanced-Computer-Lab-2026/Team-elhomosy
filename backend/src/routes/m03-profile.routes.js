import { Router } from 'express';
import { protect, authorize, requireStudentType, requireActiveAdvisor } from '../middleware/auth.js';
import { ROLES, STUDENT_TYPES } from '../constants/enums.js';
import { getMyProfile, getMyAdvisor, getMyWallet, getMyExtraHoursRequests, getMyPaymentHistory, getExtraHoursRequestHistory, chooseSettlementOption, confirmNextInstallment, payByWallet, listUsers, setAccountStatus } from '../controllers/m03-profile.controller.js';
import {
  getMyPaymentDocument,
  listFinancialRecords,
  refundPayment,
  cancelDeferredCharge,
  startGatewayPayment,
  completeGatewayPayment,
} from '../controllers/m03-payments.controller.js';

/**
 * MODULE 3: Profile, Accounts & Wallet  -  mounted at /api/profile
 * Only the Module 3 owner edits this file (avoids merge conflicts).
 * Logic lives in controllers/m03-profile.controller.js
 *
 *   4  GET   /api/profile                  -> my profile (role-dependent fields)                <- done
 *   15 GET   /api/profile/advisor          -> my assigned advisor (advising students)   <- done
 *   89 GET   /api/profile/wallet?page=&limit= -> balance + transactions                         <- done
 *   88 GET   /api/profile/my-extra-hours?page=&limit= -> my approved requests, itemized         <- done
 *   90 PATCH /api/profile/my-extra-hours/:id/choice { option } -> pay now or next installment   <- done
 *   92 POST  /api/profile/my-extra-hours/:id/confirm-installment -> deferred charge             <- done
 *   91 POST  /api/profile/my-extra-hours/:id/pay-wallet -> pay now from the wallet             <- done
 * 91/93 POST /api/profile/my-extra-hours/:id/pay-gateway -> start (or retry) a PayPal sandbox payment <- done
 * 91/93 POST /api/profile/my-payments/:id/complete-gateway { cancelled? } -> back from PayPal    <- done
 *   97 GET   /api/profile/my-payments?page=&limit= -> my payments and deferred charges          <- done
 *   95 GET   /api/profile/extra-hours-requests/:id/history -> status + decision history         <- done
 *   10 GET   /api/profile/users?search=&role=&status=&page= -> every account (admin)            <- done
 *   10 PATCH /api/profile/users/:id/status { isActive } (admin)                                <- done
 *   94 GET   /api/profile/my-payments/:id/document -> receipt or deferred confirmation          <- done
 *  102 GET   /api/profile/financial-records?request=a,b -> records of some requests (coord/admin) <- done
 *  102 POST  /api/profile/financial-records/:id/refund | /cancel { reason } (coord/admin)       <- done
 */
const router = Router();

router.get('/_ping', (_req, res) => res.json({ module: 3, ok: true }));

router.get('/', protect, getMyProfile);
router.get('/advisor', protect, requireStudentType(STUDENT_TYPES.ADVISING), getMyAdvisor);
router.get('/wallet', protect, requireStudentType(STUDENT_TYPES.ADVISING), getMyWallet);
router.get('/my-extra-hours', protect, requireStudentType(STUDENT_TYPES.ADVISING), getMyExtraHoursRequests);
router.get('/my-payments', protect, requireStudentType(STUDENT_TYPES.ADVISING), getMyPaymentHistory);
router.get('/my-payments/:id/document', protect, requireStudentType(STUDENT_TYPES.ADVISING), getMyPaymentDocument); // req 94
router.patch('/my-extra-hours/:id/choice', protect, requireStudentType(STUDENT_TYPES.ADVISING), chooseSettlementOption);
router.post('/my-extra-hours/:id/confirm-installment', protect, requireStudentType(STUDENT_TYPES.ADVISING), confirmNextInstallment);
router.post('/my-extra-hours/:id/pay-wallet', protect, requireStudentType(STUDENT_TYPES.ADVISING), payByWallet);
router.post('/my-extra-hours/:id/pay-gateway', protect, requireStudentType(STUDENT_TYPES.ADVISING), startGatewayPayment); // reqs 91, 93
router.post('/my-payments/:id/complete-gateway', protect, requireStudentType(STUDENT_TYPES.ADVISING), completeGatewayPayment); // reqs 91, 93
// Advising students (own), Advisors (their students) and the Coordinator. The controller checks whose request it is.
router.get(
  '/extra-hours-requests/:id/history',
  protect,
  authorize(ROLES.STUDENT, ROLES.ADVISOR, ROLES.COORDINATOR),
  requireActiveAdvisor,
  (req, res, next) => (req.user.role === ROLES.STUDENT ? requireStudentType(STUDENT_TYPES.ADVISING)(req, res, next) : next()),
  getExtraHoursRequestHistory
);
router.get('/users', protect, authorize(ROLES.ADMIN), listUsers);
router.patch('/users/:id/status', protect, authorize(ROLES.ADMIN), setAccountStatus);
// Req 102: Coordinator / Administrator refund a paid charge or cancel an unpaid deferred charge
const financeStaff = [protect, authorize(ROLES.COORDINATOR, ROLES.ADMIN)];
router.get('/financial-records', ...financeStaff, listFinancialRecords);
router.post('/financial-records/:id/refund', ...financeStaff, refundPayment);
router.post('/financial-records/:id/cancel', ...financeStaff, cancelDeferredCharge);

export default router;
