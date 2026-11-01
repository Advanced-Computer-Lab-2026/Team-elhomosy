import mongoose from "mongoose";

const exitExamRequestSchema = new mongoose.Schema(
  {
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    courseCode: { type: String, required: true },
    status: {
      type: String,
      enum: ["Pending", "Approved", "Rejected"],
      default: "Pending",
    },
    coordinatorNotes: { type: String, default: "" },
  },
  { timestamps: true },
);

export const ExitExamRequest = mongoose.model(
  "ExitExamRequest",
  exitExamRequestSchema,
);
