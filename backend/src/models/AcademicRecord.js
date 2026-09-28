import mongoose from 'mongoose';
import { GRADES, RECORD_STATUSES, RESULT_SEASONS } from '../constants/enums.js';

const { Schema } = mongoose;

/**
 * Module 10 (reqs 54-56, 61): one row per course attempt.
 * - Completed courses: status 'passed' (with grade)
 * - Failed / unattended: status 'failed' / 'unattended' -> mandatory-course candidates (req 61)
 * - Current courses: status 'in_progress'
 * - Remaining courses are NOT stored: compute them = curriculum courses for the major - passed courses.
 * Transcript for one academic year (req 55) = all rows with that academicYear, grouped by season.
 */
const academicRecordSchema = new Schema(
  {
    student: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
    courseCode: { type: String, required: true }, // snapshot for fast transcript display
    creditHours: { type: Number, required: true, min: 0 },
    academicYear: { type: String, required: true, match: /^\d{4}\/\d{4}$/ },
    season: { type: String, enum: RESULT_SEASONS, required: true },
    grade: { type: String, enum: [...GRADES, null], default: null }, // null while in progress
    status: { type: String, enum: RECORD_STATUSES, required: true },
  },
  { timestamps: true }
);

academicRecordSchema.index({ student: 1, academicYear: 1, season: 1 });

export const AcademicRecord = mongoose.model('AcademicRecord', academicRecordSchema);
