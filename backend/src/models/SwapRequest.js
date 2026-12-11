import mongoose from "mongoose";

const { Schema } = mongoose;

export const SWAP_STATUSES = Object.freeze({
  OPEN: "Open",
  COMPLETED: "Completed",
  WITHDRAWN: "Withdrawn",
  EXPIRED: "Expired",
});
export const SWAP_STATUS_VALUES = Object.values(SWAP_STATUSES);

// A study group as the student saw it when submitting (labels kept even if the template changes later)
const groupSchema = new Schema(
  {
    template: {
      type: Schema.Types.ObjectId,
      ref: "ScheduleTemplate",
      required: true,
    },
    studyGroup: { type: String, required: true }, // "7CS2"
    groupNumber: { type: Number, required: true },
  },
  { _id: false },
);

// One course of the requester's current schedule, copied from their processed schedule (never typed by the student)
const entrySchema = new Schema(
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
  },
  { _id: false },
);

/**
 * Module 8 (reqs 35-39): a normal student's whole-schedule swap request.
 * The current group and schedule are filled in by the server from the student's processed schedule (req 35).
 * Open -> Completed (req 37) | Withdrawn (req 39) | Expired (swap deadline passed). Only one Open request per student
 * per term (unique partial index below).
 */
const swapRequestSchema = new Schema(
  {
    student: { type: Schema.Types.ObjectId, ref: "User", required: true },
    term: { type: Schema.Types.ObjectId, ref: "Term", required: true },
    schedule: {
      type: Schema.Types.ObjectId,
      ref: "StudentSchedule",
      required: true,
    },
    currentGroup: { type: groupSchema, required: true },
    currentEntries: { type: [entrySchema], default: [] },
    courseCodes: [{ type: String }], // the registered course-code set, sorted (req 36/37 match on it)
    wantedGroup: { type: groupSchema, default: null },
    desiredGroups: {
      type: [groupSchema],
      validate: [(v) => v.length > 0, "Choose at least one desired group"],
    },
    status: {
      type: String,
      enum: SWAP_STATUS_VALUES,
      default: SWAP_STATUSES.OPEN,
    },
    withdrawnAt: { type: Date, default: null },
    withdrawnReason: { type: String, default: null }, // e.g. the coordinator moved the student to another group
    expiredAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    completedBy: { type: Schema.Types.ObjectId, ref: "User", default: null }, // req 37: the student who accepted
    // Swap chains (loops of 2-4 students): the chain this student accepted (its key, see services/swapChains.js) and the
    // chains they declined. When every member of a chain has accepted it, the swap runs by itself.
    chainAcceptedKey: { type: String, default: null },
    chainAcceptedAt: { type: Date, default: null },
    declinedChains: { type: [String], default: [] },
  },
  { timestamps: true },
);

swapRequestSchema.index(
  { student: 1, term: 1 },
  { unique: true, partialFilterExpression: { status: SWAP_STATUSES.OPEN } },
);
swapRequestSchema.index({ term: 1, status: 1 });

export const SwapRequest = mongoose.model("SwapRequest", swapRequestSchema);
