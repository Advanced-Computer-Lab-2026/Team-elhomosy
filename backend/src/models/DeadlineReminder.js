import mongoose from 'mongoose';

const { Schema } = mongoose;

/**
 * Module 2 (req 121): one advising-deadline reminder sent to one Advisor or Coordinator.
 * `key` says which reminder it was: 'd7', 'd3', 'd1' = the automatic one 7 / 3 / 1 days before the deadline,
 * 'manual-<time>' = sent now by a Coordinator. The unique index (recipient, term, key) is what stops two servers on
 * the shared database from sending the same automatic reminder twice: only the one that inserts the row sends it.
 */
const deadlineReminderSchema = new Schema(
  {
    recipient: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    term: { type: Schema.Types.ObjectId, ref: 'Term', required: true },
    key: { type: String, required: true },
    daysLeft: { type: Number, required: true }, // snapshot when it was sent
    openSchedules: { type: Number, required: true }, // how many open schedules the reminder listed
    sentBy: { type: Schema.Types.ObjectId, ref: 'User', default: null }, // null = sent automatically
  },
  { timestamps: true }
);

deadlineReminderSchema.index({ recipient: 1, term: 1, key: 1 }, { unique: true });

export const DeadlineReminder = mongoose.model('DeadlineReminder', deadlineReminderSchema);
