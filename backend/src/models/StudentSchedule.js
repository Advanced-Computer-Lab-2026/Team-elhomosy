import mongoose from "mongoose";

const { Schema } = mongoose;

/**
 * A student's schedule for one term (reqs 30-33, 49, and most of Sprint 2).
 * - Normal students: kind 'standard', created from their group's published template (req 30).
 * - Advising students: kind 'advising', built by an Advisor (Sprint 2), goes
 *   draft -> ready_for_review -> processed (and can be reopened).
 */
const scheduleEntrySchema = new Schema(
  {
    offering: {
      type: Schema.Types.ObjectId,
      ref: "CourseOffering",
      required: true,
    },
    course: { type: Schema.Types.ObjectId, ref: "Course", required: true },
    lectureGroup: { type: Schema.Types.ObjectId, default: null },
    tutorialGroup: { type: Schema.Types.ObjectId, default: null },
    labGroup: { type: Schema.Types.ObjectId, default: null },
    isMandatory: { type: Boolean, default: false }, // Sprint 2 (req 63)
    // Reqs 83, 87, 91, 92: a course beyond the allowance is added to the draft WITH its extra-hours request. Its state
    // is always read from that request (services/extraHoursEntries.js): the student sees the course only once the request
    // is settled (paid or deferred); a rejected, withdrawn, refunded or cancelled request removes it. null = a normal course.
    extraHoursRequest: { type: Schema.Types.ObjectId, ref: "ExtraHoursRequest", default: null },
  },
  { _id: false },
);

const studentScheduleSchema = new Schema(
  {
    student: { type: Schema.Types.ObjectId, ref: "User", required: true },
    term: { type: Schema.Types.ObjectId, ref: "Term", required: true },
    kind: { type: String, enum: ["standard", "advising"], required: true },
    template: {
      type: Schema.Types.ObjectId,
      ref: "ScheduleTemplate",
      default: null,
    }, // standard only
    groupNumber: { type: Number, default: null }, // standard only (used by swaps)
    status: {
      type: String,
      enum: ["draft", "ready_for_review", "processed"],
      default: "draft",
    },
    version: { type: Number, default: 1 },
    entries: [scheduleEntrySchema],
    processedAt: { type: Date, default: null },
    // Req 60: the bachelor project is not a catalogue course, so it lives here. null = not added.
    bachelorProject: {
      type: new Schema(
        {
          season: { type: String, enum: ["Winter", "Spring"], required: true },
          addedBy: { type: Schema.Types.ObjectId, ref: "User" },
          addedAt: { type: Date, default: Date.now },
        },
        { _id: false },
      ),
      default: null,
    },
  },
  { timestamps: true },
);

studentScheduleSchema.index({ student: 1, term: 1 }, { unique: true });

export const StudentSchedule = mongoose.model(
  "StudentSchedule",
  studentScheduleSchema,
);
