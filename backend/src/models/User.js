import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import {
  ROLES,
  ROLE_VALUES,
  EMAIL_DOMAINS,
  STUDENT_TYPE_VALUES,
  STUDENT_ID_REGEX,
  FACULTIES,
  MAJORS,
  ACADEMIC_STANDING,
  ACADEMIC_STANDING_VALUES,
  ENROLLMENT_STATUS,
  ADVISING_REASON_VALUES,
  WORKFLOW_STATUS_VALUES,
  PENDING_REQUEST_TYPE_VALUES,
  GPA_MIN,
  GPA_MAX,
} from '../constants/enums.js';

const { Schema } = mongoose;

/**
 * ONE collection for every account (students + staff).
 * Why: login, profile, activate/deactivate, and search-by-name/email/ID all work
 * on a single collection with no joins. Role-specific data lives in sub-documents:
 *   - `student`  only when role === 'student'
 *   - `advisor`  only when role === 'advisor'
 */

const workflowSchema = new Schema(
  {
    // Derived from completed actions (never set from a form). See constants/enums.js
    status: { type: String, enum: [...WORKFLOW_STATUS_VALUES, null], default: null },
    blockingStep: { type: String, default: null }, // e.g. "Advisor must create the draft schedule"
    pendingRequestTypes: [{ type: String, enum: PENDING_REQUEST_TYPE_VALUES }],
    updatedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const studentSchema = new Schema(
  {
    studentId: { type: String, required: true, trim: true, match: [STUDENT_ID_REGEX, 'Student ID must look like 64-12345'] },
    studentType: { type: String, enum: STUDENT_TYPE_VALUES, required: true },
    faculty: { type: String, enum: FACULTIES, default: 'MET' },
    major: { type: String, enum: MAJORS, required: true },
    currentSemester: { type: Number, min: 1, max: 10, required: true },
    studyGroup: { type: String, trim: true }, // e.g. "7CS1"
    gpa: { type: Number, min: GPA_MIN, max: GPA_MAX }, // GUC scale: lower is better
    academicStanding: { type: String, enum: ACADEMIC_STANDING_VALUES, default: ACADEMIC_STANDING.GOOD },
    consecutiveProbationSemesters: { type: Number, default: 0, min: 0 }, // req 118 (Sprint 2)
    completedHours: { type: Number, default: 0, min: 0 },
    enrollmentStatus: { type: String, enum: ENROLLMENT_STATUS, default: 'active' },
    advisingReasons: [{ type: String, enum: ADVISING_REASON_VALUES }], // advising students only
    assignedAdvisor: { type: Schema.Types.ObjectId, ref: 'User', default: null }, // Module 5, req 14
    walletBalance: { type: Number, default: 0, min: 0 }, // Module 3, req 89
    workflow: { type: workflowSchema, default: () => ({}) },
  },
  { _id: false }
);

const advisorSchema = new Schema(
  {
    // Module 5: "add/remove an advisor from the advising system" toggles this flag.
    // We NEVER delete the advisor's User document, so their past actions stay in the history (req 12).
    inAdvisingSystem: { type: Boolean, default: false },
    addedAt: { type: Date, default: null },
    removedAt: { type: Date, default: null },
  },
  { _id: false }
);

const userSchema = new Schema(
  {
    fullName: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true, minlength: 8, select: false },
    role: { type: String, enum: ROLE_VALUES, required: true },
    isActive: { type: Boolean, default: true }, // Module 3, req 10 - inactive users cannot log in

    // Module 2: password reset OTP (store a HASH of the code, never the code itself)
    passwordReset: {
      type: new Schema(
        { otpHash: String, expiresAt: Date, attempts: { type: Number, default: 0 } },
        { _id: false }
      ),
      select: false,
      default: undefined,
    },

    student: { type: studentSchema, default: undefined },
    advisor: { type: advisorSchema, default: undefined },
  },
  { timestamps: true }
);

// ---------- Indexes ----------
userSchema.index(
  { 'student.studentId': 1 },
  { unique: true, partialFilterExpression: { 'student.studentId': { $exists: true } } }
);
userSchema.index({ role: 1, 'student.studentType': 1 });
userSchema.index({ 'student.assignedAdvisor': 1 });
userSchema.index({ fullName: 1 });

// ---------- Validation ----------
userSchema.pre('validate', function () {
  const isStudent = this.role === ROLES.STUDENT;
  const domain = isStudent ? EMAIL_DOMAINS.STUDENT : EMAIL_DOMAINS.STAFF;

  if (this.email && !this.email.endsWith(domain)) {
    this.invalidate('email', `${isStudent ? 'Student' : 'Staff'} emails must end with ${domain}`);
  }
  if (isStudent && !this.student) {
    this.invalidate('student', 'Student details are required for role "student"');
  }
  if (!isStudent && this.student) {
    this.invalidate('student', 'Only students can have student details');
  }
  if (this.role === ROLES.ADVISOR && !this.advisor) {
    this.advisor = { inAdvisingSystem: false };
  }
});

// ---------- Password hashing ----------
userSchema.pre('save', async function () {
  if (!this.isModified('password')) return;
  this.password = await bcrypt.hash(this.password, 10);
});

userSchema.methods.comparePassword = function (candidate) {
  // Remember to query with .select('+password') before calling this.
  return bcrypt.compare(candidate, this.password);
};

// Never send secrets to the client
userSchema.set('toJSON', {
  transform(_doc, ret) {
    delete ret.password;
    delete ret.passwordReset;
    delete ret.__v;
    return ret;
  },
});

export const User = mongoose.model('User', userSchema);
