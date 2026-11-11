import mongoose from 'mongoose';
import { SETTLEMENT_OPTIONS } from './FinancialRecord.js';

const { Schema } = mongoose;

/**
 * Module 8, reqs 83-87, 96 (SHARED). Also used by:
 *   Module 3  the student views and settles an approved request (reqs 88, 90-95, 97, 102)
 *   Module 4  extra-hours financial records (reqs 98-101)
 *
 * Approval (req 87) sets status 'approved' and settlementStatus 'Awaiting Payment Choice'.
 * It does not activate the extra hours: that happens only after settlement (reqs 91, 92).
 * When a request is marked as 'paid' and settlement is 'wallet',
 * it should create a WalletTransaction record.
 */
export const EXTRA_HOUR_PRICES = Object.freeze({ repeated: 1000, new: 800 }); // EGP per credit hour (req 83)

// The exact labels from req 95. null until the Coordinator approves the request.
export const SETTLEMENT_STATUSES = Object.freeze({
  AWAITING_CHOICE: 'Awaiting Payment Choice',
  PAID: 'Paid',
  DEFERRED: 'Deferred to Next Installment',
  FAILED: 'Failed',
  CANCELLED: 'Cancelled',
  REFUNDED: 'Refunded',
});

const extraHoursRequestSchema = new Schema(
  {
    student: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    advisor: { type: Schema.Types.ObjectId, ref: 'User', default: null }, // who requested it (req 83)
    term: { type: Schema.Types.ObjectId, ref: 'Term', default: null }, // the term the hours are for (req 83)
    requestDetails: { type: String }, // e.g. "5 extra hours for CSEN 503"

    // The itemized cost the student sees (req 88). `amount` is the total of the subtotals.
    courses: [
      {
        _id: false,
        course: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
        creditHours: { type: Number, required: true, min: 1 },
        kind: { type: String, enum: Object.keys(EXTRA_HOUR_PRICES), required: true }, // repeated | new
        pricePerHour: { type: Number, required: true, min: 0 },
        subtotal: { type: Number, required: true, min: 0 },
      },
    ],
    amount: { type: Number, required: true, min: 0 }, // EGP

    settlementOption: {
      type: String,
      enum: ['wallet', 'cash', ...Object.values(SETTLEMENT_OPTIONS)], // the student's choice (req 90): pay_now | next_installment
    },
    reference: { type: String, trim: true }, // e.g. "EH-0012"
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected', 'paid', 'withdrawn'], // withdrawn: by the Advisor before approval (req 96)
      default: 'pending',
      required: true
    },

    // The eligibility checks made when the Advisor sent it (req 83), shown to the Coordinator (req 84)
    checks: {
      standardAllowance: { type: Number, default: null }, // hours allowed without extra hours
      maxAllowed: { type: Number, default: null }, // the most this student may reach with extra hours
      requestedHours: { type: Number, default: null },
      onProbation: { type: Boolean, default: false },
      graduatingWithinYear: { type: Boolean, default: false }, // has an Accepted graduation plan (Module 10)
    },
    withdrawnAt: { type: Date, default: null }, // req 96

    // The Coordinator's answer (req 87)
    decision: {
      by: { type: Schema.Types.ObjectId, ref: 'User', default: null },
      at: { type: Date, default: null },
      note: { type: String, trim: true, default: '' },
    },
    settlementStatus: { type: String, enum: [...Object.values(SETTLEMENT_STATUSES), null], default: null },
    activatedAt: { type: Date, default: null }, // set once the approved hours and courses are usable (reqs 91, 92)
  },
  { timestamps: true }
);

export const ExtraHoursRequest = mongoose.model('ExtraHoursRequest', extraHoursRequestSchema);
