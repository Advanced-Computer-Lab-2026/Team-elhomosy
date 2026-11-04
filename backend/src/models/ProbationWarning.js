import mongoose from 'mongoose';

const { Schema } = mongoose;

export const PROBATION_WARNING_STATUSES = Object.freeze({ SENDING: 'sending', SENT: 'sent', FAILED: 'failed' });

/**
 * Module 2 (req 118): the warning email sent to an advising student after their second consecutive
 * probation semester. One row per student per term. The unique index is what stops two servers on the
 * shared database from both sending it: only the one that inserts the row sends the email.
 */
const probationWarningSchema = new Schema(
  {
    student: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    term: { type: Schema.Types.ObjectId, ref: 'Term', required: true },
    status: { type: String, enum: Object.values(PROBATION_WARNING_STATUSES), default: PROBATION_WARNING_STATUSES.SENDING },
    consecutiveSemesters: { type: Number, required: true }, // snapshot when the email was sent
    gpa: { type: Number },
    emailedTo: { type: String },
    sentAt: { type: Date, default: null },
    sendCount: { type: Number, default: 0 }, // > 1 when a coordinator sent it again
    lastSentBy: { type: Schema.Types.ObjectId, ref: 'User', default: null }, // null = sent automatically
    error: { type: String, default: null },
  },
  { timestamps: true }
);

probationWarningSchema.index({ student: 1, term: 1 }, { unique: true });

export const ProbationWarning = mongoose.model('ProbationWarning', probationWarningSchema);
