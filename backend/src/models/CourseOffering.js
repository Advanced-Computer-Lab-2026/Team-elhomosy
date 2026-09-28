import mongoose from 'mongoose';
import { DAYS, MAJORS, SLOT_TYPES, TIME_REGEX } from '../constants/enums.js';

const { Schema } = mongoose;

/**
 * Module 7 (reqs 22-27): a catalogue course delivered in one term.
 *
 * A "group" = one lecture/tutorial/lab group (e.g. Tutorial 3).
 * A group can meet MORE THAN ONCE a week: in the curriculum "2 hours = 1 session", so
 * MATH 103 (4 lecture hours) has 2 lecture sessions per week. Hence `sessions` is an array.
 * Capacity belongs to the group (a student joins the whole group, i.e. all its sessions).
 */
const sessionSchema = new Schema(
  {
    day: { type: String, enum: DAYS, required: true },
    startTime: { type: String, match: TIME_REGEX, required: true }, // "08:15"
    endTime: { type: String, match: TIME_REGEX, required: true }, // "09:45"
    room: { type: String, trim: true, required: true }, // "C7.301"
  },
  { _id: false }
);

const groupSchema = new Schema(
  {
    type: { type: String, enum: SLOT_TYPES, required: true },
    groupNumber: { type: Number, required: true, min: 1 },
    sessions: { type: [sessionSchema], validate: [(v) => v.length > 0, 'A group needs at least one session'] },
    maxCapacity: { type: Number, required: true, min: 0 },
    // Only change this with atomic $inc updates (two advisors must never take the same last seat)
    assignedCount: { type: Number, default: 0, min: 0 },
  },
  { toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

groupSchema.virtual('remainingCapacity').get(function () {
  return this.maxCapacity - this.assignedCount;
});

const courseOfferingSchema = new Schema(
  {
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
    term: { type: Schema.Types.ObjectId, ref: 'Term', required: true },
    instructors: [{ type: String, trim: true }],
    eligibleGroups: [
      new Schema(
        { major: { type: String, enum: MAJORS, required: true }, semester: { type: Number, min: 1, max: 10, required: true } },
        { _id: false }
      ),
    ],
    isPublished: { type: Boolean, default: false },
    groups: [groupSchema],
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

courseOfferingSchema.index({ course: 1, term: 1 }, { unique: true }); // one offering per course per term
courseOfferingSchema.index({ term: 1, isPublished: 1 });

export const CourseOffering = mongoose.model('CourseOffering', courseOfferingSchema);
