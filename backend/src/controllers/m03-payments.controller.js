import mongoose from 'mongoose';
import { FinancialRecord, SETTLEMENT_OPTIONS, FINANCIAL_STATUSES } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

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
