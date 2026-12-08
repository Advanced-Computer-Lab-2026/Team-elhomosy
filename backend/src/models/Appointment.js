import mongoose from 'mongoose';

const { Schema } = mongoose;

/**
 * Module 11 (Advising appointments): an advising student's meeting with their advisor in one OfficeHourSlot.
 * The rules (20-minute meetings, booking window, cancel until 2 hours before) live in services/appointmentRules.js.
 *
 * Status is DERIVED from what happened: booking makes it 'booked'; cancelling makes it 'cancelled'
 * (cancelledBy + cancelledAt); the advisor marks it 'met' or 'missed' after the meeting.
 * Only ONE booked appointment per slot, and ONE booked appointment per student per term (partial unique indexes).
 */
export const APPOINTMENT_TOPICS = Object.freeze({
  MY_SCHEDULE: 'my_schedule',
  EXTRA_HOURS: 'extra_hours',
  GRADUATION_PLAN: 'graduation_plan',
  OTHER: 'other',
});
export const APPOINTMENT_TOPIC_VALUES = Object.values(APPOINTMENT_TOPICS);

export const APPOINTMENT_STATUSES = Object.freeze({
  BOOKED: 'booked',
  CANCELLED: 'cancelled',
  MET: 'met',
  MISSED: 'missed',
});
export const APPOINTMENT_STATUS_VALUES = Object.values(APPOINTMENT_STATUSES);
// The statuses that keep the slot taken (a cancelled meeting frees it again).
export const SLOT_TAKING_STATUSES = [APPOINTMENT_STATUSES.BOOKED, APPOINTMENT_STATUSES.MET, APPOINTMENT_STATUSES.MISSED];

export const CANCELLED_BY = Object.freeze({ STUDENT: 'student', ADVISOR: 'advisor' });

const appointmentSchema = new Schema(
  {
    slot: { type: Schema.Types.ObjectId, ref: 'OfficeHourSlot', required: true },
    student: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    advisor: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    term: { type: Schema.Types.ObjectId, ref: 'Term', required: true },

    topic: { type: String, enum: APPOINTMENT_TOPIC_VALUES, required: true },
    studentNote: { type: String, trim: true, maxlength: [500, 'The note can be at most 500 characters'], default: '' },

    status: { type: String, enum: APPOINTMENT_STATUS_VALUES, default: APPOINTMENT_STATUSES.BOOKED },
    cancelledBy: { type: String, enum: Object.values(CANCELLED_BY), default: undefined },
    cancelledAt: { type: Date, default: null },

    // after the meeting (advisor)
    advisorNote: { type: String, trim: true, maxlength: 1000, default: '' },
    tickedPoints: { type: [String], default: [] },

    lastRemindedAt: { type: Date, default: null }, // the reminder job does not send twice

    // the meeting itself (advisor): "Start meeting" sets startedAt; "End meeting & save" stores the plan with the note
    startedAt: { type: Date, default: null },
    endedAt: { type: Date, default: null },
    plan: {
      type: new Schema(
        {
          addedToDraft: { type: [String], default: [] }, // course codes added to the draft during the meeting
          agreed: { type: [String], default: [] }, // picked in the meeting but not (yet) added to the draft
          removalsRequested: { type: [String], default: [] }, // mandatory-removal requests sent during the meeting
          hours: { type: Number, default: 0 }, // the term's hours with the plan
          effort: { type: Number, default: 0 }, // hours + 3 for each course on a weak base (services/meetingPlan.js)
          load: { type: String, default: '' }, // light | balanced | heavy
          savedAt: { type: Date, default: null },
        },
        { _id: false }
      ),
      default: null,
    },
  },
  { timestamps: true }
);

appointmentSchema.pre('validate', function () {
  if (this.status === APPOINTMENT_STATUSES.CANCELLED && !this.cancelledBy) {
    this.invalidate('cancelledBy', 'A cancelled meeting needs who cancelled it');
  }
});

const booked = { partialFilterExpression: { status: APPOINTMENT_STATUSES.BOOKED } };
appointmentSchema.index({ slot: 1 }, { unique: true, ...booked }); // a time is booked by one student at most
appointmentSchema.index({ student: 1, term: 1 }, { unique: true, ...booked }); // one open meeting per student per term
appointmentSchema.index({ advisor: 1, status: 1 }); // the advisor's meetings
appointmentSchema.index({ slot: 1, status: 1 }); // is this time taken?

export const Appointment = mongoose.model('Appointment', appointmentSchema);

// Exported from here too, so models/index.js needs one line for the whole feature.
export { OfficeHourSlot } from './OfficeHourSlot.js';
