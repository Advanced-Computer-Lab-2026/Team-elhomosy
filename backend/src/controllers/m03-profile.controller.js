import mongoose from 'mongoose';
import {
  User,
  Term,
  WalletTransaction,
  ExtraHoursRequest,
  FinancialRecord,
  SETTLEMENT_OPTIONS,
  SETTLEMENT_STATUSES,
  PAYMENT_METHODS,
  FINANCIAL_STATUSES,
} from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { notifyDeferredChargeAdded, notifyPaymentCompleted } from '../services/notificationEvents.js'; // Module 2, req 117
import { syncAdvisingWorkflow } from '../services/advisingWorkflow.js'; // derives the advising workflow status (req 6)
import { paging, studentSearch, toArray } from '../utils/query.js';
import { ROLES, ROLE_VALUES, STUDENT_TYPES } from '../constants/enums.js';

/**
 * MODULE 3: Profile, Accounts & Wallet.
 * The profile, advisor and wallet handlers read the logged-in user from req.user (set by `protect`),
 * never an id from the URL, so users can only ever see their own data. Only the admin-only account
 * handlers (req 10) work on other users.
 * Only the Module 3 owner edits this file.
 */

/** Only the advisor fields students may see (never the whole user document). */
const advisorView = (a) => (a ? { _id: a._id, fullName: a.fullName, email: a.email } : null);

// ---------------------------------------------------------------- GET /api/profile  (req 4)

/**
 * My profile. Everyone gets full name, GUC email and role. Students also get their student
 * details and schedule status; advising students also get their assigned advisor.
 */
export const getMyProfile = asyncHandler(async (req, res) => {
  const user = req.user;
  const profile = { _id: user._id, fullName: user.fullName, email: user.email, role: user.role };

  if (user.role === ROLES.STUDENT) {
    const s = user.student;
    profile.student = {
      studentId: s.studentId,
      studentType: s.studentType,
      major: s.major,
      currentSemester: s.currentSemester,
      academicStanding: s.academicStanding,
      scheduleStatus: s.workflow?.status ?? null,
    };

    // "Assigned Advisor (when applicable)": only advising students have one
    if (s.studentType === STUDENT_TYPES.ADVISING) {
      await user.populate({ path: 'student.assignedAdvisor', select: 'fullName email' });
      profile.student.assignedAdvisor = advisorView(user.student.assignedAdvisor);
    }
  }

  res.json({ profile });
});

// ---------------------------------------------------------------- GET /api/profile/advisor  (req 15)

/** The advising student's assigned advisor: name and GUC email only, or null if none is assigned yet. */
export const getMyAdvisor = asyncHandler(async (req, res) => {
  await req.user.populate({ path: 'student.assignedAdvisor', select: 'fullName email' });
  res.json({ advisor: advisorView(req.user.student?.assignedAdvisor) });
});

// ---------------------------------------------------------------- GET /api/profile/wallet  (req 89)

/**
 * The advising student's wallet: current balance + transaction history, newest first.
 * Each row: credit (refund) or debit (payment), amount, date, related request/payment and resulting balance.
 */
export const getMyWallet = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paging(req.query);
  const filter = { student: req.user._id };

  const [items, total] = await Promise.all([
    WalletTransaction.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    WalletTransaction.countDocuments(filter),
  ]);

  res.json({ balance: req.user.student?.walletBalance ?? 0, items, total, page, limit });
});

// ---------------------------------------------------------------- GET /api/profile/my-extra-hours  (req 88)

/**
 * The advising student's own Coordinator-approved extra-hours requests, newest first, with their courses,
 * credit hours, price per hour, subtotals and total. Pending and rejected requests are not included.
 */
export const getMyExtraHoursRequests = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paging(req.query);
  // Rejected requests are listed too, so the student sees the Coordinator's decision (req 95). Pending ones are not.
  const filter = { student: req.user._id, status: { $in: ['approved', 'paid', 'rejected'] } };

  const [items, total] = await Promise.all([
    ExtraHoursRequest.find(filter)
      .select('reference courses amount status settlementOption settlementStatus createdAt')
      .populate('courses.course', 'code name')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    ExtraHoursRequest.countDocuments(filter),
  ]);

  // A confirmed deferral shows its charge (req 92); a paid request shows its payment (req 91)
  const records = await FinancialRecord.find({
    request: { $in: items.map((r) => r._id) },
    status: { $in: [FINANCIAL_STATUSES.OUTSTANDING, FINANCIAL_STATUSES.PAID] },
  })
    .select('request reference amount settlementOption method installment confirmedAt paidAt status')
    .lean();
  const recordFor = (r, option) =>
    records.find((f) => String(f.request) === String(r._id) && f.settlementOption === option) ?? null;

  // Req 93: the latest card attempt that did not succeed, so the student can retry it
  const attempts = await FinancialRecord.find({
    request: { $in: items.map((r) => r._id) },
    method: PAYMENT_METHODS.GATEWAY,
    status: { $in: [FINANCIAL_STATUSES.FAILED, FINANCIAL_STATUSES.CANCELLED] },
  })
    .select('request reference status history createdAt')
    .sort({ createdAt: -1 })
    .lean();
  const lastFailedAttempt = (r) => {
    const a = attempts.find((f) => String(f.request) === String(r._id));
    return a ? { _id: a._id, reference: a.reference, status: a.status, reason: a.history?.at(-1)?.note ?? '' } : null;
  };

  res.json({
    items: items.map((r) => ({
      ...r,
      deferredCharge: recordFor(r, SETTLEMENT_OPTIONS.NEXT_INSTALLMENT),
      payment: recordFor(r, SETTLEMENT_OPTIONS.PAY_NOW),
      lastFailedAttempt: lastFailedAttempt(r),
    })),
    total,
    page,
    limit,
  });
});

// ---------------------------------------------------------------- GET /api/profile/my-payments  (req 97)

/**
 * The advising student's own payment and deferred-charge history, newest first.
 * Each record shows its request, reference, settlement option (and method), amount, date and status.
 */
export const getMyPaymentHistory = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paging(req.query);
  const filter = { student: req.user._id };

  const [items, total] = await Promise.all([
    FinancialRecord.find(filter)
      .select('request reference amount settlementOption method status installment paidAt confirmedAt createdAt')
      .populate('request', 'reference')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    FinancialRecord.countDocuments(filter),
  ]);

  res.json({ items, total, page, limit });
});

// ---------------------------------------------------------------- GET /api/profile/extra-hours-requests/:id/history  (req 95)

const REQUEST_DECISION_LABELS = { approved: 'Approved', paid: 'Approved', rejected: 'Rejected' };
const RECORD_EVENT_LABELS = {
  // Only outcomes (the statuses req 95 lists); "payment started" steps are left out of the history.
  [SETTLEMENT_OPTIONS.PAY_NOW]: {
    [FINANCIAL_STATUSES.PAID]: SETTLEMENT_STATUSES.PAID,
    [FINANCIAL_STATUSES.FAILED]: SETTLEMENT_STATUSES.FAILED,
    [FINANCIAL_STATUSES.CANCELLED]: SETTLEMENT_STATUSES.CANCELLED,
    [FINANCIAL_STATUSES.REFUNDED]: SETTLEMENT_STATUSES.REFUNDED,
  },
  [SETTLEMENT_OPTIONS.NEXT_INSTALLMENT]: {
    [FINANCIAL_STATUSES.OUTSTANDING]: SETTLEMENT_STATUSES.DEFERRED,
    [FINANCIAL_STATUSES.CANCELLED]: SETTLEMENT_STATUSES.CANCELLED,
  },
};
const personView = (p) => (p ? { fullName: p.fullName, role: p.role } : null);

/**
 * The status and decision history of one extra-hours request, oldest first: submitted, the Coordinator's decision
 * and note, Awaiting Payment Choice, then every payment and deferred-charge change (Paid, Deferred to Next
 * Installment, Failed, Cancelled, Refunded). Students see only their own requests, Advisors their students' requests,
 * the Coordinator every request.
 */
export const getExtraHoursRequestHistory = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(400, 'Invalid request id');

  const request = await ExtraHoursRequest.findById(req.params.id)
    .populate('student', 'fullName student.studentId student.assignedAdvisor')
    .populate('advisor', 'fullName role')
    .populate('decision.by', 'fullName role')
    .lean();

  const me = req.user;
  const isMe = (id) => id && String(id) === String(me._id);
  const allowed =
    me.role === ROLES.COORDINATOR ||
    (me.role === ROLES.STUDENT && isMe(request?.student?._id)) ||
    (me.role === ROLES.ADVISOR && (isMe(request?.advisor?._id) || isMe(request?.student?.student?.assignedAdvisor)));
  if (!request || !allowed) throw new ApiError(404, 'Extra-hours request not found');

  const events = [{ at: request.createdAt, label: 'Submitted', by: personView(request.advisor), note: '' }];

  const decision = REQUEST_DECISION_LABELS[request.status];
  if (decision) {
    const decidedAt = request.decision?.at ?? request.updatedAt; // older requests have no decision date
    events.push({ at: decidedAt, label: decision, by: personView(request.decision?.by), note: request.decision?.note ?? '' });
    if (decision === 'Approved' && request.settlementStatus) {
      events.push({ at: decidedAt, label: SETTLEMENT_STATUSES.AWAITING_CHOICE, by: null, note: '' });
    }
  }

  const records = await FinancialRecord.find({ request: request._id }).populate('history.by', 'fullName role').lean();
  for (const record of records) {
    for (const h of record.history ?? []) {
      const label = RECORD_EVENT_LABELS[record.settlementOption]?.[h.status];
      if (label) events.push({ at: h.at, label, by: personView(h.by), note: h.note ?? '', reference: record.reference });
    }
  }
  events.sort((a, b) => new Date(a.at) - new Date(b.at));

  res.json({
    request: {
      _id: request._id,
      reference: request.reference,
      student: request.student ? { fullName: request.student.fullName, studentId: request.student.student?.studentId } : null,
      amount: request.amount,
      status: request.settlementStatus ?? REQUEST_DECISION_LABELS[request.status] ?? 'Pending',
    },
    events,
  });
});

// ---------------------------------------------------------------- PATCH /api/profile/my-extra-hours/:id/choice  (req 90)

/**
 * The student picks pay now or next installment, and can change it while the request awaits a choice.
 * The settlement status stays Awaiting Payment Choice until an option is confirmed (reqs 91, 92).
 */
export const chooseSettlementOption = asyncHandler(async (req, res) => {
  const { option } = req.body ?? {};
  if (!Object.values(SETTLEMENT_OPTIONS).includes(option)) throw new ApiError(400, 'Choose to pay now or add to the next installment');
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(400, 'Invalid request id');

  const request = await ExtraHoursRequest.findOneAndUpdate(
    { _id: req.params.id, student: req.user._id, status: 'approved', settlementStatus: SETTLEMENT_STATUSES.AWAITING_CHOICE },
    { $set: { settlementOption: option } },
    { new: true }
  );
  if (!request) throw new ApiError(409, 'This request is not waiting for a payment choice');

  res.json({ request: { _id: request._id, settlementOption: request.settlementOption, settlementStatus: request.settlementStatus } });
});

// ---------------------------------------------------------------- POST /api/profile/my-extra-hours/:id/confirm-installment  (req 92)

/** The installment after a term. No installment dates exist in the system, so it is named after the next term. */
function nextInstallmentLabel(term) {
  const [startYear, endYear] = term.academicYear.split('/').map(Number);
  if (term.season === 'Winter') return `Spring ${term.academicYear} installment`;
  if (term.season === 'Spring') return `Summer ${term.academicYear} installment`;
  return `Winter ${startYear + 1}/${endYear + 1} installment`;
}

/**
 * The student confirms adding the amount to the next installment. This creates an outstanding deferred charge and
 * activates the approved hours immediately. Nothing is charged to the wallet or gateway.
 */
export const confirmNextInstallment = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(400, 'Invalid request id');

  const term = await Term.findOne({ isCurrent: true });
  if (!term) throw new ApiError(409, 'There is no current term to link the installment to');

  // One atomic update, so a double click or a second tab can't defer the same request twice.
  const now = new Date();
  const request = await ExtraHoursRequest.findOneAndUpdate(
    {
      _id: req.params.id,
      student: req.user._id,
      status: 'approved',
      settlementStatus: SETTLEMENT_STATUSES.AWAITING_CHOICE,
      settlementOption: SETTLEMENT_OPTIONS.NEXT_INSTALLMENT,
    },
    { $set: { settlementStatus: SETTLEMENT_STATUSES.DEFERRED, activatedAt: now } },
    { new: true }
  );
  if (!request) throw new ApiError(409, 'Choose to add this request to the next installment first. It may already be settled.');

  let charge;
  try {
    charge = await FinancialRecord.create({
      request: request._id,
      student: req.user._id,
      amount: request.amount,
      settlementOption: SETTLEMENT_OPTIONS.NEXT_INSTALLMENT,
      status: FINANCIAL_STATUSES.OUTSTANDING,
      reference: `DEF-${String(request._id).slice(-6).toUpperCase()}`,
      installment: { label: nextInstallmentLabel(term) },
      confirmedAt: now,
      history: [{ status: FINANCIAL_STATUSES.OUTSTANDING, at: now, by: req.user._id }],
    });
  } catch (err) {
    // No charge, so the request must not stay deferred and activated.
    await ExtraHoursRequest.updateOne(
      { _id: request._id },
      { $set: { settlementStatus: SETTLEMENT_STATUSES.AWAITING_CHOICE, activatedAt: null } }
    );
    throw err;
  }

  await syncAdvisingWorkflow(req.user._id);
  await notifyDeferredChargeAdded(charge); // never throws
  res.status(201).json({
    request: { _id: request._id, settlementStatus: request.settlementStatus, activatedAt: request.activatedAt },
    deferredCharge: {
      _id: charge._id,
      reference: charge.reference,
      amount: charge.amount,
      installment: charge.installment,
      confirmedAt: charge.confirmedAt,
      status: charge.status,
    },
  });
});

// ---------------------------------------------------------------- POST /api/profile/my-extra-hours/:id/pay-wallet  (req 91)

/**
 * Pay the whole approved amount from the wallet (no split payments). The balance is checked and taken in one
 * atomic update, and the hours are activated only after the payment succeeded.
 */
export const payByWallet = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(400, 'Invalid request id');

  const awaitingPayNow = {
    _id: req.params.id,
    student: req.user._id,
    status: 'approved',
    settlementStatus: SETTLEMENT_STATUSES.AWAITING_CHOICE,
    settlementOption: SETTLEMENT_OPTIONS.PAY_NOW,
  };
  const request = await ExtraHoursRequest.findOne(awaitingPayNow);
  if (!request) throw new ApiError(409, 'Choose to pay this request now first. It may already be settled.');
  const { amount } = request;

  // 1. Take the money only if the balance covers the whole amount.
  const user = await User.findOneAndUpdate(
    { _id: req.user._id, 'student.walletBalance': { $gte: amount } },
    { $inc: { 'student.walletBalance': -amount } },
    { new: true }
  );
  if (!user) {
    throw new ApiError(400, `Your wallet balance is not enough to pay EGP ${amount.toLocaleString('en-US')}. Pay with PayPal or add it to the next installment.`);
  }
  const refundWallet = () => User.updateOne({ _id: req.user._id }, { $inc: { 'student.walletBalance': amount } });

  // 2. Settle the request. If another tab settled it in the meantime, give the money back.
  const now = new Date();
  const settled = await ExtraHoursRequest.findOneAndUpdate(
    awaitingPayNow,
    { $set: { status: 'paid', settlementStatus: SETTLEMENT_STATUSES.PAID, activatedAt: now } },
    { new: true }
  );
  if (!settled) {
    await refundWallet();
    throw new ApiError(409, 'This request was already settled. Your wallet was not charged.');
  }

  // 3. The payment record (req 97) and the wallet debit (req 89)
  const recordId = new mongoose.Types.ObjectId();
  const reference = `PAY-${String(recordId).slice(-8).toUpperCase()}`;
  let payment;
  try {
    [payment] = await Promise.all([
      FinancialRecord.create({
        _id: recordId,
        request: settled._id,
        student: req.user._id,
        amount,
        settlementOption: SETTLEMENT_OPTIONS.PAY_NOW,
        method: PAYMENT_METHODS.WALLET,
        status: FINANCIAL_STATUSES.PAID,
        reference,
        paidAt: now,
        history: [{ status: FINANCIAL_STATUSES.PAID, at: now, by: req.user._id }],
      }),
      WalletTransaction.create({
        student: req.user._id,
        type: 'debit',
        amount,
        balanceAfter: user.student.walletBalance,
        description: 'Extra-hours payment',
        reference: { kind: 'FinancialRecord', id: recordId, label: `Payment #${reference} for ${settled.reference ?? 'extra hours'}` },
      }),
    ]);
  } catch (err) {
    // Undo everything, so the student is never charged without a record.
    await Promise.all([
      refundWallet(),
      ExtraHoursRequest.updateOne(
        { _id: settled._id },
        { $set: { status: 'approved', settlementStatus: SETTLEMENT_STATUSES.AWAITING_CHOICE, activatedAt: null } }
      ),
      FinancialRecord.deleteOne({ _id: recordId }),
      WalletTransaction.deleteOne({ 'reference.id': recordId }),
    ]);
    throw err;
  }

  await syncAdvisingWorkflow(req.user._id);
  await notifyPaymentCompleted(payment); // never throws

  res.status(201).json({
    request: { _id: settled._id, settlementStatus: settled.settlementStatus, activatedAt: settled.activatedAt },
    payment: {
      _id: payment._id,
      reference: payment.reference,
      amount: payment.amount,
      settlementOption: payment.settlementOption,
      method: payment.method,
      paidAt: payment.paidAt,
      status: payment.status,
    },
    walletBalance: user.student.walletBalance,
  });
});

// ---------------------------------------------------------------- GET /api/profile/users  (req 10)

/**
 * Every account (students and staff) for the admin's "User accounts" page.
 * ?search= full name, GUC email or student ID · ?role=student,advisor · ?status=active|inactive · ?page=&limit=
 */
export const listUsers = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paging(req.query);
  const filter = { ...studentSearch(req.query.search) };

  const roles = toArray(req.query.role)?.filter((r) => ROLE_VALUES.includes(r));
  if (roles?.length) filter.role = { $in: roles };

  // Accounts are active unless isActive is explicitly false. Both values selected = no filter.
  const statuses = toArray(req.query.status) ?? [];
  if (statuses.includes('active') && !statuses.includes('inactive')) filter.isActive = { $ne: false };
  if (statuses.includes('inactive') && !statuses.includes('active')) filter.isActive = false;

  const [items, total] = await Promise.all([
    User.find(filter)
      .select('fullName email role isActive student.studentId')
      .sort({ role: 1, fullName: 1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    User.countDocuments(filter),
  ]);

  res.json({ items, total, page, limit });
});

// ---------------------------------------------------------------- PATCH /api/profile/users/:id/status  (req 10)

/**
 * Admin activates or deactivates an account. Only `isActive` changes, so all academic, scheduling and
 * audit history stays. `protect` already refuses every request from an inactive account.
 */
export const setAccountStatus = asyncHandler(async (req, res) => {
  const { isActive } = req.body ?? {};
  if (typeof isActive !== 'boolean') throw new ApiError(400, 'isActive must be true or false');
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(400, 'Invalid user id');
  if (req.user._id.equals(req.params.id)) throw new ApiError(400, 'You cannot change the status of your own account');

  const user = await User.findByIdAndUpdate(req.params.id, { $set: { isActive } }, { new: true });
  if (!user) throw new ApiError(404, 'User not found');

  res.json({ user: { _id: user._id, fullName: user.fullName, email: user.email, role: user.role, isActive: user.isActive } });
});
