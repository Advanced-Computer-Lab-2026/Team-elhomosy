import mongoose from 'mongoose';
import { ROLE_VALUES } from '../constants/enums.js';

const { Schema } = mongoose;

/**
 * Schedule activity history (reqs 123-126, Sprint 2), defined now because req 12 depends on it:
 * "Removing an advisor does not delete the advisor's previous actions from the schedule activity history."
 * That's why each entry keeps a SNAPSHOT of the staff member (name, email, role) at the time of the action.
 * Insert-only: never update or delete rows.
 */
const scheduleActivitySchema = new Schema(
  {
    student: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    studentId: { type: String, required: true }, // snapshot, e.g. "58-12345"
    action: { type: String, enum: ['processed', 'reopened'], required: true },
    scheduleVersion: { type: Number, required: true },
    performedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    staffSnapshot: {
      fullName: { type: String, required: true },
      email: { type: String, required: true },
      role: { type: String, enum: ROLE_VALUES, required: true },
    },
    reason: { type: String, trim: true }, // required when action === 'reopened'
  },
  { timestamps: true }
);

export const ScheduleActivity = mongoose.model('ScheduleActivity', scheduleActivitySchema);
