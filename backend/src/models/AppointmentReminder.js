import mongoose from 'mongoose';

const { Schema } = mongoose;

/**
 * Module 11 (Advising appointments, coordinator): when the coordinator last reminded about one advising student's
 * meeting this term. One document per student per term; the reminder went to the student (book a meeting) or to
 * their advisor (add office hours). At most one reminder per student per day (Cairo), see the coordinator controller.
 */
const appointmentReminderSchema = new Schema(
  {
    student: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    term: { type: Schema.Types.ObjectId, ref: 'Term', required: true },
    lastRemindedAt: { type: Date, required: true },
    lastTarget: { type: String, enum: ['student', 'advisor'], required: true },
    remindedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    count: { type: Number, default: 1 },
  },
  { timestamps: true }
);

appointmentReminderSchema.index({ student: 1, term: 1 }, { unique: true });

export const AppointmentReminder = mongoose.model('AppointmentReminder', appointmentReminderSchema);
