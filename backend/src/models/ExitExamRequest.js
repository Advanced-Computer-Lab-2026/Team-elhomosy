import mongoose from "mongoose";

export const EXIT_EXAM_REASONS = Object.freeze({
  NOT_OFFERED: "not_offered",
  NO_VALID_PLACEMENT: "no_valid_placement",
});

const exitExamRequestSchema = new mongoose.Schema(
  {
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    advisor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    }, // who asked (req 108)
    courseCode: { type: String, required: true },
    reasonType: {
      type: String,
      enum: [...Object.values(EXIT_EXAM_REASONS), null],
      default: null,
    },
    reason: { type: String, trim: true, default: "" }, // why it cannot be placed in a next term (req 108)
    status: {
      type: String,
      enum: ["Pending", "Approved", "Rejected"],
      default: "Pending",
    },
    coordinatorNotes: { type: String, default: "" }, // the response note (req 109)
    decidedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    decidedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

export const ExitExamRequest = mongoose.model(
  "ExitExamRequest",
  exitExamRequestSchema,
);
