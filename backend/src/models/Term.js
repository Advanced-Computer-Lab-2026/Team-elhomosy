import mongoose from 'mongoose';
import { SEASONS } from '../constants/enums.js';

const { Schema } = mongoose;

/** Module 6 (reqs 16, 17): academic term and its deadlines. */
const termSchema = new Schema(
  {
    academicYear: { type: String, required: true, match: [/^\d{4}\/\d{4}$/, 'Use the format 2026/2027'] },
    season: { type: String, enum: SEASONS, required: true },
    termStart: { type: Date, required: true },
    termEnd: { type: Date, required: true },
    teachingStart: { type: Date, required: true },
    teachingEnd: { type: Date, required: true },
    advisingDeadline: { type: Date, required: true },
    swapDeadline: { type: Date, required: true }, // normal-student whole-schedule-swap deadline
    isCurrent: { type: Boolean, default: false },
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

termSchema.index({ academicYear: 1, season: 1 }, { unique: true });

termSchema.virtual('name').get(function () {
  return `${this.season} ${this.academicYear}`;
});

termSchema.pre('validate', function () {
  if (this.termStart && this.termEnd && this.termStart >= this.termEnd) {
    this.invalidate('termEnd', 'Term end must be after term start');
  }
  if (this.teachingStart && this.teachingEnd && this.teachingStart >= this.teachingEnd) {
    this.invalidate('teachingEnd', 'Teaching end must be after teaching start');
  }
  if (this.teachingStart && this.termStart && this.teachingStart < this.termStart) {
    this.invalidate('teachingStart', 'Teaching must start inside the term');
  }
  if (this.teachingEnd && this.termEnd && this.teachingEnd > this.termEnd) {
    this.invalidate('teachingEnd', 'Teaching must end inside the term');
  }
  // The two deadlines must fall inside the term. Compared by calendar day (UTC), so a deadline on the term's last day is allowed.
  const day = (d) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const outside = (d) => d && this.termStart && this.termEnd && (day(d) < day(this.termStart) || day(d) > day(this.termEnd));
  if (outside(this.advisingDeadline)) this.invalidate('advisingDeadline', 'The advising deadline must be inside the term');
  if (outside(this.swapDeadline)) this.invalidate('swapDeadline', 'The swap deadline must be inside the term');
});

/** Helper for every module: is a deadline still open? */
termSchema.methods.isBeforeDeadline = function (field, now = new Date()) {
  return this[field] && now <= this[field];
};

export const Term = mongoose.model('Term', termSchema);
