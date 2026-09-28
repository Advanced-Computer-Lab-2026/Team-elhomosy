import mongoose from 'mongoose';

const { Schema } = mongoose;

/**
 * Module 3 (req 89): wallet history. The current balance is User.student.walletBalance;
 * each change inserts one row here with the resulting balance.
 */
const walletTransactionSchema = new Schema(
  {
    student: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    type: { type: String, enum: ['credit', 'debit'], required: true }, // credit = refund, debit = payment
    amount: { type: Number, required: true, min: 0.01 }, // EGP
    balanceAfter: { type: Number, required: true, min: 0 },
    description: { type: String, trim: true },
    // What caused it (an extra-hours request or a payment - Sprint 2 models)
    reference: {
      kind: { type: String }, // e.g. 'ExtraHoursRequest', 'Payment'
      id: { type: Schema.Types.ObjectId },
      label: { type: String }, // human readable, e.g. "Extra-hours request #EH-0012"
    },
  },
  { timestamps: true }
);

export const WalletTransaction = mongoose.model('WalletTransaction', walletTransactionSchema);
