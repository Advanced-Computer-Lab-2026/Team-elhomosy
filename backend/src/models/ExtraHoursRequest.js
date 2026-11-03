import mongoose from 'mongoose';

const { Schema } = mongoose;

/**
 * Req 98: Extra-hours financial records.
 * This model tracks the request for extra hours and its payment status.
 * When a request is marked as 'paid' and settlement is 'wallet',
 * it should create a WalletTransaction record.
 */
const extraHoursRequestSchema = new Schema(
  {
    student: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    requestDetails: { type: String, required: true }, // e.g. "5 extra hours for CSEN 503"
    amount: { type: Number, required: true, min: 0 }, // EGP
    settlementOption: {
      type: String,
      enum: ['wallet', 'cash'],
      required: true
    },
    reference: { type: String, trim: true }, // e.g. "EH-0012"
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected', 'paid'],
      default: 'pending',
      required: true
    },
  },
  { timestamps: true }
);

export const ExtraHoursRequest = mongoose.model('ExtraHoursRequest', extraHoursRequestSchema);
