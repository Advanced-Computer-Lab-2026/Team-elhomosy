import mongoose from 'mongoose';

const { Schema } = mongoose;

/**
 * Module 11 (Advising appointments): one bookable office-hour time of an advisor (20 minutes, see
 * services/appointmentRules.js). Whether it is free or booked is DERIVED from the Appointment that points to it
 * (an Appointment with status 'booked', 'met' or 'missed'), never stored here.
 */
const officeHourSlotSchema = new Schema(
  {
    advisor: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    term: { type: Schema.Types.ObjectId, ref: 'Term', required: true },
    start: { type: Date, required: true },
    end: { type: Date, required: true },
    place: { type: String, trim: true, maxlength: 200, default: '' }, // a room or a meeting link
  },
  { timestamps: true }
);

officeHourSlotSchema.pre('validate', function () {
  if (this.start && this.end && this.end <= this.start) this.invalidate('end', 'The end time must be after the start time');
});

// An advisor never has two times starting at the same moment.
officeHourSlotSchema.index({ advisor: 1, start: 1 }, { unique: true });
officeHourSlotSchema.index({ term: 1, start: 1 }); // students: the free times of the term

export const OfficeHourSlot = mongoose.model('OfficeHourSlot', officeHourSlotSchema);
