import mongoose from "mongoose";

const mandatoryRemovalRequestSchema = new mongoose.Schema(
  {
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    advisor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    courseCode: {
      type: String,
      required: true,
    },
    reasonType: {
      type: String,
      required: true,
      enum: [
        "wrong_designation_makeup",
        "deferral_over_157_hours",
        "deferral_restricted_pair",
        "other", // req 64 allows other valid cases: the advisor explains, the Coordinator judges
      ],
    },
    reason: {
      type: String,
      required: true,
    },
    term: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Term",
      required: true,
    },
    status: {
      type: String,
      enum: ["Pending", "Approved", "Rejected"],
      default: "Pending",
      index: true,
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    coordinatorNotes: {
      type: String,
      default: "",
    },
  },
  { timestamps: true },
);

// Indexes for coordinator's list & sorting
mandatoryRemovalRequestSchema.index({ status: 1, createdAt: -1 });

// Partial unique index to stop duplicate pending requests for the same student and course
mandatoryRemovalRequestSchema.index(
  { student: 1, courseCode: 1 },
  { unique: true, partialFilterExpression: { status: "Pending" } },
);

export const MandatoryRemovalRequest = mongoose.model(
  "MandatoryRemovalRequest",
  mandatoryRemovalRequestSchema,
);
