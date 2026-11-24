import mongoose from "mongoose";

const termSchema = new mongoose.Schema(
  {
    season: {
      type: String,
      enum: ["Winter", "Spring", "Summer"],
      required: true,
    },
    year: { type: String, required: true }, // e.g., "2026/27"
    plannedCourses: [{ type: String, required: true }], // Array of course codes e.g., ["CSEN701", "CSEN702"]
  },
  { _id: false },
);

const graduationPlanSchema = new mongoose.Schema(
  {
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    advisor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    status: {
      type: String,
      enum: ["Draft", "Submitted", "Accepted", "Rejected"],
      default: "Draft",
    },
    coordinatorNotes: { type: String, default: "" },
    // req 113: the Coordinator who accepted or rejected the plan and when (shown on the request page)
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    decidedAt: { type: Date, default: null },
    submittedAt: { type: Date, default: null },
    exitExamCourse: { type: String, default: null },
    terms: [termSchema],
  },
  { timestamps: true },
);

export const GraduationPlan = mongoose.model(
  "GraduationPlan",
  graduationPlanSchema,
);
