import mongoose from 'mongoose';

const { Schema } = mongoose;

/**
 * Module 5 (req 14): history of advisor assignments for an advising student.
 * The CURRENT advisor lives on User.student.assignedAdvisor (fast to filter/search).
 * Every change is ALSO appended here, so reassignment "preserves advisor history".
 * Rows are only ever inserted - never updated or deleted.
 */
const advisorAssignmentSchema = new Schema(
  {
    student: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    advisor: { type: Schema.Types.ObjectId, ref: 'User', default: null }, // null = unassigned
    previousAdvisor: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    action: { type: String, enum: ['assigned', 'reassigned', 'unassigned'], required: true },
    reason: { type: String, trim: true },
    performedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

export const AdvisorAssignment = mongoose.model('AdvisorAssignment', advisorAssignmentSchema);
