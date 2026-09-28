import mongoose from 'mongoose';

const { Schema } = mongoose;

/**
 * Module 5 (reqs 11, 12): log of advisors being added to / removed from the advising system.
 * Insert-only. Handy for the email in req 13 and for auditing who did what.
 */
const advisorMembershipLogSchema = new Schema(
  {
    advisor: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    action: { type: String, enum: ['added', 'removed'], required: true },
    performedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

export const AdvisorMembershipLog = mongoose.model('AdvisorMembershipLog', advisorMembershipLogSchema);
