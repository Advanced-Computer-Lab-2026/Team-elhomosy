import mongoose from 'mongoose';
import {
  User,
  WalletTransaction,
  ExtraHoursRequest,
  FinancialRecord,
  SETTLEMENT_OPTIONS,
  SETTLEMENT_STATUSES,
  PAYMENT_METHODS,
  FINANCIAL_STATUSES,
} from '../models/index.js';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { notifyReversal, notifyPaymentCompleted } from '../services/notificationEvents.js'; // Module 2, req 117
import { syncAdvisingWorkflow } from '../services/advisingWorkflow.js'; // derives the advising workflow status (req 6)
import { createOrder, captureOrder, toGatewayAmount } from '../services/paypal.js';
import { toArray } from '../utils/query.js';
import { removeExtraHoursEntries } from '../services/extraHoursEntries.js'; // req 102: the course leaves the schedule

/**
 * MODULE 3: extra-hours payment documents (and later the other payment handlers).
 * Kept apart from m03-profile.controller.js so payment work doesn't collide with the profile handlers.
 * Only the Module 3 owner edits this file.
 */

// ---------------------------------------------------------------- POST /api/profile/my-extra-hours/:id/pay-gateway  (reqs 91, 93)

/**
 * Pay now by the PayPal SANDBOX. Creates a pending payment record and a PayPal order, and returns the PayPal page
 * the student is sent to. Card or PayPal login details are typed on PayPal's page only, never here.
 * Retrying after a failed or cancelled attempt (req 93) is the same call: every attempt is its own record.
 */
export const startGatewayPayment = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(400, 'Invalid request id');

  const request = await ExtraHoursRequest.findOne({
    _id: req.params.id,
    student: req.user._id,
    status: 'approved',
    settlementStatus: SETTLEMENT_STATUSES.AWAITING_CHOICE,
    settlementOption: SETTLEMENT_OPTIONS.PAY_NOW,
  });
  if (!request) throw new ApiError(409, 'Choose to pay this request now first. It may already be settled.');

  const now = new Date();
  // An earlier attempt the student never finished counts as cancelled, so only one attempt is open at a time.
  await FinancialRecord.updateMany(
    { request: request._id, method: PAYMENT_METHODS.GATEWAY, status: FINANCIAL_STATUSES.PENDING },
    {
      $set: { status: FINANCIAL_STATUSES.CANCELLED },
      $push: { history: { status: FINANCIAL_STATUSES.CANCELLED, at: now, note: 'Not finished on PayPal; a new attempt was started' } },
    }
  );

  const recordId = new mongoose.Types.ObjectId();
  const reference = `PAY-${String(recordId).slice(-8).toUpperCase()}`;
  const gatewayAmount = toGatewayAmount(request.amount);
  const record = await FinancialRecord.create({
    _id: recordId,
    request: request._id,
    student: req.user._id,
    amount: request.amount,
    settlementOption: SETTLEMENT_OPTIONS.PAY_NOW,
    method: PAYMENT_METHODS.GATEWAY,
    status: FINANCIAL_STATUSES.PENDING,
    reference,
    gatewayAmount,
    history: [{ status: FINANCIAL_STATUSES.PENDING, at: now, by: req.user._id, note: `PayPal sandbox, ${gatewayAmount.currency} ${gatewayAmount.value}` }],
  });

  const back = `${env.CLIENT_URL}/my-extra-hours?record=${recordId}`;
  try {
    const { orderId, approveUrl } = await createOrder({
      amount: gatewayAmount,
      reference,
      description: `Extra hours ${request.reference ?? ''}`.trim(),
      returnUrl: `${back}&paypal=return`,
      cancelUrl: `${back}&paypal=cancel`,
    });
    await FinancialRecord.updateOne({ _id: record._id }, { $set: { gatewayOrderId: orderId } });
    res.status(201).json({ recordId, reference, approveUrl, gatewayAmount });
  } catch (err) {
    await FinancialRecord.updateOne(
      { _id: record._id },
      { $set: { status: FINANCIAL_STATUSES.FAILED }, $push: { history: { status: FINANCIAL_STATUSES.FAILED, at: new Date(), note: err.message } } }
    );
    throw err;
  }
});

// ---------------------------------------------------------------- POST /api/profile/my-payments/:id/complete-gateway  (reqs 91, 93)

const paymentView = (r) => ({
  _id: r._id,
  reference: r.reference,
  amount: r.amount,
  settlementOption: r.settlementOption,
  method: r.method,
  status: r.status,
  paidAt: r.paidAt,
  gatewayTransactionId: r.gatewayTransactionId,
});

/**
 * The student is back from PayPal. { cancelled: true } when they cancelled there; otherwise the payment is taken.
 * Paid -> the request is Paid and its hours become active, only now (req 91).
 * Declined or cancelled -> the attempt is Failed / Cancelled and the request stays Awaiting Payment Choice, so the
 * student can retry (req 93) or choose another option. Safe to call twice: a finished attempt is just returned.
 */
export const completeGatewayPayment = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(400, 'Invalid record id');
  const record = await FinancialRecord.findOne({ _id: req.params.id, student: req.user._id, method: PAYMENT_METHODS.GATEWAY });
  if (!record) throw new ApiError(404, 'Payment not found');
  if (record.status !== FINANCIAL_STATUSES.PENDING) return res.json({ payment: paymentView(record) });

  const finish = async (status, set, note) => {
    const done = await FinancialRecord.findOneAndUpdate(
      { _id: record._id, status: FINANCIAL_STATUSES.PENDING }, // only one return can finish it
      { $set: { status, ...set }, $push: { history: { status, at: new Date(), by: req.user._id, note } } },
      { new: true }
    );
    return done ?? (await FinancialRecord.findById(record._id));
  };

  if (req.body?.cancelled) {
    const cancelled = await finish(FINANCIAL_STATUSES.CANCELLED, {}, 'Cancelled on PayPal');
    return res.json({ payment: paymentView(cancelled) });
  }

  const result = await captureOrder(record.gatewayOrderId);
  if (!result.paid) {
    const failed = await finish(FINANCIAL_STATUSES.FAILED, {}, result.reason);
    return res.json({ payment: paymentView(failed), reason: result.reason });
  }

  const now = new Date();
  const paid = await finish(FINANCIAL_STATUSES.PAID, { paidAt: now, gatewayTransactionId: result.captureId }, 'Paid on PayPal');
  const settled = await ExtraHoursRequest.findOneAndUpdate(
    { _id: record.request, settlementStatus: SETTLEMENT_STATUSES.AWAITING_CHOICE },
    { $set: { status: 'paid', settlementStatus: SETTLEMENT_STATUSES.PAID, activatedAt: now } },
    { new: true }
  );
  if (!settled) {
    // Settled another way in the meantime (e.g. wallet in another tab): the money stays recorded as paid,
    // and the Coordinator can refund it to the wallet (req 102).
    await FinancialRecord.updateOne(
      { _id: record._id },
      { $push: { history: { status: FINANCIAL_STATUSES.PAID, at: now, note: 'The request was already settled; refund this payment to the wallet' } } }
    );
  } else {
    await syncAdvisingWorkflow(settled.student);
    await notifyPaymentCompleted(paid); // never throws
  }

  res.json({
    payment: paymentView(paid),
    request: settled ? { _id: settled._id, settlementStatus: settled.settlementStatus, activatedAt: settled.activatedAt } : null,
  });
});

// ---------------------------------------------------------------- GET /api/profile/my-payments/:id/document  (req 94)

/**
 * The advising student's own receipt or deferred-payment confirmation.
 *  - receipt: a paid (or later refunded) payment. Shows the payment method and transaction reference.
 *  - deferred confirmation: an outstanding deferred charge. Shows the installment, amount due and confirmation date,
 *    and is never called a receipt or paid.
 * Failed, pending and cancelled records have no document.
 */
export const getMyPaymentDocument = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(400, 'Invalid record id');

  const record = await FinancialRecord.findOne({ _id: req.params.id, student: req.user._id })
    .populate({ path: 'request', select: 'reference courses', populate: { path: 'courses.course', select: 'code name' } })
    .lean();
  if (!record) throw new ApiError(404, 'Payment record not found');

  const isReceipt =
    record.settlementOption === SETTLEMENT_OPTIONS.PAY_NOW &&
    [FINANCIAL_STATUSES.PAID, FINANCIAL_STATUSES.REFUNDED].includes(record.status);
  const isDeferred =
    record.settlementOption === SETTLEMENT_OPTIONS.NEXT_INSTALLMENT && record.status === FINANCIAL_STATUSES.OUTSTANDING;
  if (!isReceipt && !isDeferred) throw new ApiError(409, 'There is no receipt or confirmation for this record');

  const common = {
    reference: record.reference,
    student: { fullName: req.user.fullName, studentId: req.user.student?.studentId, email: req.user.email },
    request: {
      reference: record.request?.reference ?? null,
      courses: (record.request?.courses ?? []).map((c) => ({
        code: c.course?.code ?? '—',
        name: c.course?.name ?? '',
        creditHours: c.creditHours,
        kind: c.kind,
        pricePerHour: c.pricePerHour,
        subtotal: c.subtotal,
      })),
    },
  };

  const document = isReceipt
    ? {
        type: 'receipt',
        ...common,
        method: record.method,
        // The gateway's own id for card payments; a wallet payment's reference is ours.
        transactionReference: record.gatewayTransactionId ?? record.reference,
        amountPaid: record.amount,
        paidAt: record.paidAt,
        refundedAt: record.status === FINANCIAL_STATUSES.REFUNDED ? (record.reversal?.at ?? null) : null,
      }
    : {
        type: 'deferred_confirmation',
        ...common,
        installment: record.installment?.label ?? null,
        amountDue: record.amount,
        confirmedAt: record.confirmedAt,
      };

  res.json({ document });
});

// ---------------------------------------------------------------- GET /api/profile/financial-records?request=a,b  (req 102)

/** Coordinator / Administrator: the financial records of some extra-hours requests, so their pages can refund or cancel. */
export const listFinancialRecords = asyncHandler(async (req, res) => {
  const requestIds = (toArray(req.query.request) ?? []).filter((id) => mongoose.isValidObjectId(id));
  if (!requestIds.length) return res.json({ items: [] });

  const items = await FinancialRecord.find({ request: { $in: requestIds } })
    .select('request reference amount settlementOption method status installment paidAt confirmedAt reversal createdAt')
    .sort({ createdAt: -1 })
    .lean();
  res.json({ items });
});

// ---------------------------------------------------------------- POST /api/profile/financial-records/:id/refund | /cancel  (req 102)

const recordView = (r) => ({
  _id: r._id,
  request: r.request,
  reference: r.reference,
  amount: r.amount,
  settlementOption: r.settlementOption,
  method: r.method,
  status: r.status,
  reversal: r.reversal,
});

/** An optional reason (req 102 does not ask for one); when given, it is kept in the reversal history. */
function reasonFrom(req) {
  const reason = String(req.body?.reason ?? '').trim();
  if (reason.length > 500) throw new ApiError(400, 'The reason can be at most 500 characters');
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(400, 'Invalid record id');
  return reason || undefined;
}

/**
 * Marks the record reversed in ONE atomic update that only matches while it is still paid / outstanding and has no
 * reversal, so it can never be refunded or cancelled twice (two clicks, two coordinators).
 */
async function claimReversal({ id, option, fromStatus, toStatus, kind, by, reason, at }) {
  const record = await FinancialRecord.findOneAndUpdate(
    { _id: id, settlementOption: option, status: fromStatus, reversal: null },
    {
      $set: { status: toStatus, reversal: { kind, by, at, reason } },
      $push: { history: { status: toStatus, at, by, note: reason } },
    },
    { new: true }
  );
  if (record) return record;

  const exists = await FinancialRecord.exists({ _id: id });
  if (!exists) throw new ApiError(404, 'Financial record not found');
  throw new ApiError(
    409,
    kind === 'refund'
      ? 'Only a paid payment that has not been refunded can be refunded'
      : 'Only an outstanding deferred charge that has not been cancelled can be cancelled'
  );
}

/** The request is cancelled (reason recorded) and its extra hours are no longer active. */
const revokeRequest = (requestId, settlementStatus) =>
  ExtraHoursRequest.updateOne({ _id: requestId }, { $set: { settlementStatus, activatedAt: null } });

/** Refund a paid charge to the student's wallet (never twice) and revoke the hours. */
export const refundPayment = asyncHandler(async (req, res) => {
  const reason = reasonFrom(req);
  const at = new Date();
  const record = await claimReversal({
    id: req.params.id,
    option: SETTLEMENT_OPTIONS.PAY_NOW,
    fromStatus: FINANCIAL_STATUSES.PAID,
    toStatus: FINANCIAL_STATUSES.REFUNDED,
    kind: 'refund',
    by: req.user._id,
    reason,
    at,
  });

  let student;
  let credit;
  try {
    student = await User.findOneAndUpdate(
      { _id: record.student },
      { $inc: { 'student.walletBalance': record.amount } },
      { new: true }
    );
    credit = await WalletTransaction.create({
      student: record.student,
      type: 'credit',
      amount: record.amount,
      balanceAfter: student.student.walletBalance,
      description: 'Refund for cancelled extra hours',
      reference: { kind: 'FinancialRecord', id: record._id, label: `Refund of payment #${record.reference}` },
    });
  } catch (err) {
    // Put everything back, so a record is never marked refunded without the money in the wallet.
    if (student) await User.updateOne({ _id: record.student }, { $inc: { 'student.walletBalance': -record.amount } });
    await FinancialRecord.updateOne(
      { _id: record._id },
      { $set: { status: FINANCIAL_STATUSES.PAID, reversal: null }, $pop: { history: 1 } }
    );
    throw err;
  }

  await Promise.all([
    FinancialRecord.updateOne({ _id: record._id }, { $set: { 'reversal.walletTransaction': credit._id } }),
    revokeRequest(record.request, SETTLEMENT_STATUSES.REFUNDED),
  ]);
  // req 102: "revoke the related extra hours and unapplied schedule additions": the course leaves a draft / ready schedule;
  // a processed one is left as it is and the advisor and Coordinator are told to reopen it (req 82)
  await removeExtraHoursEntries(record.request, { why: 'refunded', actor: req.user });
  await syncAdvisingWorkflow(record.student);
  await notifyReversal(record, req.user); // never throws

  res.json({ record: { ...recordView(record), reversal: { ...record.reversal.toObject(), walletTransaction: credit._id } }, walletBalance: student.student.walletBalance });
});

/** Cancel an unpaid deferred charge: removed from the next installment, the wallet is not touched. */
export const cancelDeferredCharge = asyncHandler(async (req, res) => {
  const reason = reasonFrom(req);
  const record = await claimReversal({
    id: req.params.id,
    option: SETTLEMENT_OPTIONS.NEXT_INSTALLMENT,
    fromStatus: FINANCIAL_STATUSES.OUTSTANDING,
    toStatus: FINANCIAL_STATUSES.CANCELLED,
    kind: 'cancellation',
    by: req.user._id,
    reason,
    at: new Date(),
  });
  await revokeRequest(record.request, SETTLEMENT_STATUSES.CANCELLED);
  await removeExtraHoursEntries(record.request, { why: 'cancelled', actor: req.user }); // req 102, as for a refund
  await syncAdvisingWorkflow(record.student);
  await notifyReversal(record, req.user); // never throws

  res.json({ record: recordView(record) });
});
