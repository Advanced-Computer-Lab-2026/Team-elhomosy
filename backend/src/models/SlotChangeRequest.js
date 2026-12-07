import mongoose from 'mongoose';
import { SLOT_TYPES } from '../constants/enums.js';

const { Schema } = mongoose;

/**
 * Module 7, reqs 40-42 (SHARED). Also used by:
 *   Module 5  reviews them (reqs 43-48): list, search, filter, compare, approve / reject
 *   Module 9  processing a schedule is blocked while one is pending (req 81)
 *   Module 2  notifications (reqs 117, 119)
 *
 * An advising student asks to change ONE assigned group (lecture, tutorial or lab) of one course in their
 * schedule. The student never changes it directly: an Advisor or the Coordinator approves it (choosing the exact
 * replacement group, req 48) or rejects it.
 *
 * After creating, withdrawing, approving or rejecting a request, call
 *   syncSlotChangeWorkflow(studentId)   (services/slotChangeWorkflow.js)
 * so the student's workflow status ("Change Request Pending") and pending-request types stay right.
 * To move the student's seat on approval, use moveSlot() from services/seats.js.
 */
export const SLOT_CHANGE_STATUSES = Object.freeze({
  PENDING: 'pending',
  APPROVED: 'approved',
  REJECTED: 'rejected',
  WITHDRAWN: 'withdrawn',
});
export const SLOT_CHANGE_STATUS_VALUES = Object.values(SLOT_CHANGE_STATUSES);

const slotChangeRequestSchema = new Schema(
  {
    student: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    schedule: { type: Schema.Types.ObjectId, ref: 'StudentSchedule', required: true }, // the advising StudentSchedule
    term: { type: Schema.Types.ObjectId, ref: 'Term', required: true },
    advisor: { type: Schema.Types.ObjectId, ref: 'User', default: null }, // the student's advisor when they asked

    // which group the student wants changed
    offering: { type: Schema.Types.ObjectId, ref: 'CourseOffering', required: true },
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
    slotType: { type: String, enum: SLOT_TYPES, required: true }, // lecture | tutorial | lab
    currentGroup: { type: Schema.Types.ObjectId, required: true }, // _id of a group inside offering.groups
    wantedGroup: { type: Schema.Types.ObjectId, default: null }, // optional: the group they want to join (swap chains)
    note: { type: String, trim: true, maxlength: 500, default: '' }, // the student's optional note

    status: { type: String, enum: SLOT_CHANGE_STATUS_VALUES, default: SLOT_CHANGE_STATUSES.PENDING },

    // the answer (Module 5)
    replacementGroup: { type: Schema.Types.ObjectId, default: null }, // required when approved (req 48)
    responseNote: { type: String, trim: true, maxlength: 500, default: '' },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
    withdrawnAt: { type: Date, default: null },
  },
  { timestamps: true } // createdAt = submission date (Module 5 filters by it)
);

// An approved request must name the new group, and it can't be the same group.
slotChangeRequestSchema.pre('validate', function () {
  if (this.wantedGroup && String(this.wantedGroup) === String(this.currentGroup)) {
    this.invalidate('wantedGroup', 'The wanted group must be different from the current one');
  }
  if (this.status === SLOT_CHANGE_STATUSES.APPROVED) {
    if (!this.replacementGroup) this.invalidate('replacementGroup', 'An approved request needs the replacement group');
    else if (String(this.replacementGroup) === String(this.currentGroup)) this.invalidate('replacementGroup', 'The replacement group must be different');
  }
});

slotChangeRequestSchema.index({ student: 1, createdAt: -1 }); // req 41: a student's own requests
slotChangeRequestSchema.index({ status: 1, createdAt: -1 }); // Module 5 lists and filters
slotChangeRequestSchema.index({ advisor: 1, status: 1 }); // Module 5: an advisor's students
slotChangeRequestSchema.index({ schedule: 1, status: 1 }); // Module 9: "any pending for this schedule?"
// Only ONE pending request per student for the same course and group type.
slotChangeRequestSchema.index(
  { student: 1, offering: 1, slotType: 1 },
  { unique: true, partialFilterExpression: { status: SLOT_CHANGE_STATUSES.PENDING } }
);

export const SlotChangeRequest = mongoose.model('SlotChangeRequest', slotChangeRequestSchema);