import mongoose from 'mongoose';
import { MAJORS } from '../constants/enums.js';

const { Schema } = mongoose;

/**
 * Module 8 (reqs 28-30, 34): standard schedule for normal students of one
 * major + semester + study group (e.g. CS, semester 7, group 3 -> "7CS3").
 * Each entry points to an offering and the chosen lecture / tutorial / lab group
 * (group _ids from CourseOffering.groups).
 */
const templateEntrySchema = new Schema(
  {
    offering: { type: Schema.Types.ObjectId, ref: 'CourseOffering', required: true },
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
    lectureGroup: { type: Schema.Types.ObjectId, default: null },
    tutorialGroup: { type: Schema.Types.ObjectId, default: null },
    labGroup: { type: Schema.Types.ObjectId, default: null },
  },
  { _id: false }
);

const scheduleTemplateSchema = new Schema(
  {
    term: { type: Schema.Types.ObjectId, ref: 'Term', required: true },
    major: { type: String, enum: MAJORS, required: true },
    semester: { type: Number, min: 1, max: 10, required: true },
    groupNumber: { type: Number, required: true, min: 1 },
    studyGroup: { type: String, trim: true }, // display label, e.g. "7CS3"
    isPublished: { type: Boolean, default: false },
    entries: [templateEntrySchema],
  },
  { timestamps: true }
);

scheduleTemplateSchema.index({ term: 1, major: 1, semester: 1, groupNumber: 1 }, { unique: true });

export const ScheduleTemplate = mongoose.model('ScheduleTemplate', scheduleTemplateSchema);
