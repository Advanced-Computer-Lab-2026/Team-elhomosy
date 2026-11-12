import mongoose from 'mongoose';
import {
  User,
  WalletTransaction,
  ExtraHoursRequest,
  FinancialRecord,
  SETTLEMENT_OPTIONS,
  SETTLEMENT_STATUSES,
  FINANCIAL_STATUSES,
} from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { notifyReversal } from '../services/notificationEvents.js'; // Module 2, req 117
import { toArray } from '../utils/query.js';

/**
 * MODULE 3: extra-hours payment documents (and later the other payment handlers).
 * Kept apart from m03-profile.controller.js so payment work doesn't collide with the profile handlers.
 * Only the Module 3 owner edits this file.
 */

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

/** A reason is required, so the reversal history explains what happened. */
function reasonFrom(req) {
  const reason = String(req.body?.reason ?? '').trim();
  if (!reason) throw new ApiError(400, 'Give a reason for this reversal');
  if (reason.length > 500) throw new ApiError(400, 'The reason can be at most 500 characters');
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(400, 'Invalid record id');
  return reason;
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
  await notifyReversal(record, req.user); // never throws

  res.json({ record: recordView(record) });
});
