import mongoose from 'mongoose';
import { DAYS, TIME_REGEX } from '../constants/enums.js';

const { Schema } = mongoose;

const timeRangeSchema = new Schema(
  {
    day: { type: String, enum: [...DAYS, 'Any'], default: 'Any' },
    start: { type: String, match: TIME_REGEX, required: true },
    end: { type: String, match: TIME_REGEX, required: true },
  },
  { _id: false }
);

export const PREFERENCE_KEYS = [
  'preferredDays',
  'avoidedDays',
  'preferredTimeRanges',
  'avoidedTimeRanges',
  'preferredGroups',
  'desiredDaysOff',
];

/** Module 8 (reqs 57, 58): an advising student's scheduling preferences for a term. */
const schedulingPreferenceSchema = new Schema(
  {
    student: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    term: { type: Schema.Types.ObjectId, ref: 'Term', required: true },
    preferredDays: [{ type: String, enum: DAYS }],
    avoidedDays: [{ type: String, enum: DAYS }],
    preferredTimeRanges: [timeRangeSchema],
    avoidedTimeRanges: [timeRangeSchema],
    preferredGroups: [{ type: Number, min: 1 }],
    desiredDaysOff: [{ type: String, enum: DAYS }],
    note: { type: String, trim: true, maxlength: 1000 },
    priorityOrder: [{ type: String, enum: PREFERENCE_KEYS }], // most important first
  },
  { timestamps: true } // updatedAt = "last update time" shown in req 58
);

schedulingPreferenceSchema.index({ student: 1, term: 1 }, { unique: true });

export const SchedulingPreference = mongoose.model('SchedulingPreference', schedulingPreferenceSchema);
