import mongoose from "mongoose";

const { Schema } = mongoose;

/**
 * One row per attempt to settle an approved extra-hours request:
 *   pay_now           a payment by wallet or gateway   pending -> paid | failed | cancelled, paid -> refunded
 *   next_installment  a deferred charge                outstanding -> cancelled
 * A failed or cancelled gateway payment is retried with a NEW row (req 93), so one request can have several.
 *
 * Never store card numbers, CVVs or gateway passwords (req 91): only the gateway's own transaction id.
 */
export const SETTLEMENT_OPTIONS = Object.freeze({
  PAY_NOW: "pay_now",
  NEXT_INSTALLMENT: "next_installment",
});
export const PAYMENT_METHODS = Object.freeze({
  WALLET: "wallet",
  GATEWAY: "gateway",
});
export const FINANCIAL_STATUSES = Object.freeze({
  PENDING: "pending", // gateway payment started, not finished yet
  PAID: "paid",
  FAILED: "failed",
  CANCELLED: "cancelled", // gateway payment cancelled, or deferred charge cancelled (req 102)
  OUTSTANDING: "outstanding", // deferred charge waiting for the installment (req 92)
  REFUNDED: "refunded", // money returned to the wallet (req 102)
});

const financialRecordSchema = new Schema(
  {
    request: {
      type: Schema.Types.ObjectId,
      ref: "ExtraHoursRequest",
      required: true,
    },
    student: { type: Schema.Types.ObjectId, ref: "User", required: true },
    amount: { type: Number, required: true, min: 0 }, // EGP, the approved total of the request (req 88)
    settlementOption: {
      type: String,
      enum: Object.values(SETTLEMENT_OPTIONS),
      required: true,
    },
    method: {
      type: String,
      enum: [...Object.values(PAYMENT_METHODS), null],
      default: null,
    }, // pay_now only
    status: {
      type: String,
      enum: Object.values(FINANCIAL_STATUSES),
      required: true,
    },

    // Transaction or deferred-charge reference: searched by Module 4 (req 99), printed on receipts (req 94)
    reference: { type: String, required: true, unique: true, trim: true }, // e.g. PAY-0001, DEF-0001
    gatewayTransactionId: { type: String, default: null }, // the gateway's payment id once paid (req 94 receipt)
    gatewayOrderId: { type: String, default: null }, // the gateway's checkout order, used to finish the payment (req 91)
    gatewayAmount: {
      currency: { type: String, default: null }, // PayPal has no EGP, so the sandbox charge is in USD
      value: { type: String, default: null },
    },

    // Deferred charge only (reqs 92, 94)
    installment: {
      label: { type: String, trim: true },
      dueDate: { type: Date },
    },

    paidAt: { type: Date, default: null },
    confirmedAt: { type: Date, default: null }, // when the student confirmed the deferral (req 94)

    // Set once (req 102): a record that already has a reversal can't be refunded or cancelled again.
    reversal: {
      type: new Schema(
        {
          kind: {
            type: String,
            enum: ["refund", "cancellation"],
            required: true,
          },
          by: { type: Schema.Types.ObjectId, ref: "User", required: true },
          at: { type: Date, default: Date.now },
          reason: { type: String, trim: true },
          walletTransaction: {
            type: Schema.Types.ObjectId,
            ref: "WalletTransaction",
            default: null,
          }, // refunds only
        },
        { _id: false },
      ),
      default: null,
    },

    // Every status change, so the history is kept (reqs 95, 102)
    history: [
      {
        _id: false,
        status: {
          type: String,
          enum: Object.values(FINANCIAL_STATUSES),
          required: true,
        },
        at: { type: Date, default: Date.now },
        by: { type: Schema.Types.ObjectId, ref: "User", default: null },
        note: { type: String, trim: true },
      },
    ],
  },
  { timestamps: true }, // createdAt = the record's date (Module 4 filters by it)
);

// A payment needs its method; a deferred charge needs its installment and is never charged to a wallet or gateway (req 92).
financialRecordSchema.pre("validate", function () {
  if (this.settlementOption === SETTLEMENT_OPTIONS.PAY_NOW && !this.method) {
    this.invalidate("method", "A payment needs a method: wallet or gateway");
  }
  if (this.settlementOption === SETTLEMENT_OPTIONS.NEXT_INSTALLMENT) {
    if (this.method)
      this.invalidate(
        "method",
        "A deferred charge is not paid by wallet or gateway",
      );
    if (!this.installment?.label)
      this.invalidate(
        "installment.label",
        "A deferred charge needs its installment",
      );
  }
});

financialRecordSchema.index({ student: 1, createdAt: -1 }); // req 97: a student's own history
financialRecordSchema.index({ request: 1, createdAt: -1 }); // all attempts for one request (reqs 93, 95)
financialRecordSchema.index({ settlementOption: 1, status: 1, createdAt: -1 }); // Module 4 filters (req 100)

export const FinancialRecord = mongoose.model(
  "FinancialRecord",
  financialRecordSchema,
);
