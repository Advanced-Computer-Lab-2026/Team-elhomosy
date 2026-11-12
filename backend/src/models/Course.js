import mongoose from "mongoose";
import {
  COURSE_TYPES,
  FACULTIES,
  MAJORS,
  SEASONS,
} from "../constants/enums.js";
const { Schema } = mongoose;

/**
 * Module 6 (reqs 18-21, 128): course catalogue.
 * - `code` is the business key ("CSEN 704"). Prerequisites are stored as codes so the
 *   CSV import can reference courses by code.
 * - A course can sit in a different semester per major (e.g. DMET 502 is semester 5 for DMET
 *   and semester 7 for CS), hence `recommendedFor` is a list.
 * - creditHours = lecture + tutorial + lab hours from the curriculum sheet (this matches the
 *   34/30/28/24 hour allowances in req 59).
 */

const courseSchema = new Schema(
  {
    code: { type: String, required: true, unique: true, trim: true }, // "CSEN 704"
    name: { type: String, required: true, trim: true },
    lectureHours: { type: Number, default: 0, min: 0 },
    tutorialHours: { type: Number, default: 0, min: 0 },
    labHours: { type: Number, default: 0, min: 0 },
    creditHours: { type: Number, required: true, min: 0 },
    courseType: { type: String, enum: COURSE_TYPES, required: true },
    faculty: { type: String, enum: FACULTIES, default: "MET" },
    recommendedFor: [
      new Schema(
        {
          major: { type: String, enum: MAJORS, required: true },
          semester: { type: Number, min: 1, max: 10, required: true },
        },
        { _id: false },
      ),
    ],
    offeringSeasons: [{ type: String, enum: SEASONS }],
    prerequisites: [{ type: String, trim: true }], // course codes
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  },
);

courseSchema.virtual("majors").get(function () {
  return [...new Set((this.recommendedFor || []).map((r) => r.major))];
});

export const Course = mongoose.model("Course", courseSchema);
