import mongoose from 'mongoose';
import { ROLE_VALUES } from '../constants/enums.js';

const { Schema } = mongoose;

/** The two actions the history records (req 123). Use these, never raw strings. */
export const SCHEDULE_ACTIONS = Object.freeze({ PROCESSED: 'processed', REOPENED: 'reopened' });
export const SCHEDULE_ACTION_VALUES = Object.values(SCHEDULE_ACTIONS);

/**
 * Schedule activity history (the Sprint 2 "ActivityLog", reqs 123-126). Defined in Sprint 1 because req 12 depends on it:
 * "Removing an advisor does not delete the advisor's previous actions from the schedule activity history."
 * That's why each entry keeps a SNAPSHOT of the staff member (name, email, role) at the time of the action.
 * Insert-only: never update or delete rows. Write entries ONLY through logActivity() in utils/activity.js.
 */
const scheduleActivitySchema = new Schema(
  {
    student: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    studentId: { type: String, required: true }, // snapshot, e.g. "58-12345"
    action: { type: String, enum: SCHEDULE_ACTION_VALUES, required: true },
    scheduleVersion: { type: Number, required: true },
    performedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    staffSnapshot: {
      fullName: { type: String, required: true },
      email: { type: String, required: true },
      role: { type: String, enum: ROLE_VALUES, required: true },
    },
    reason: { type: String, trim: true }, // required when action === 'reopened' (enforced below)
  },
  { timestamps: true }
);

scheduleActivitySchema.index({ createdAt: -1 });

scheduleActivitySchema.pre('validate', function requireReopenReason(next) {
  if (this.action === SCHEDULE_ACTIONS.REOPENED && !this.reason?.trim()) {
    this.invalidate('reason', 'A reopening reason is required');
  }
  next();
});

export const ScheduleActivity = mongoose.model('ScheduleActivity', scheduleActivitySchema);
