import { AdvisorAssignment } from '../models/index.js';

/**
 * One student as the Students pages (Module 4) and the Advising Students pages (Module 5) show it, so both
 * modules always return the SAME shape. `student.assignedAdvisor` must be populated with STUDENT_ADVISOR_FIELDS.
 */
export const STUDENT_ADVISOR_FIELDS = 'fullName email advisor.inAdvisingSystem';

export const studentView = (u) => {
  const s = u.student;
  const advisor = s.assignedAdvisor;
  return {
    _id: u._id,
    fullName: u.fullName,
    email: u.email,
    isActive: u.isActive,
    studentId: s.studentId,
    studentType: s.studentType,
    faculty: s.faculty,
    major: s.major,
    currentSemester: s.currentSemester,
    studyGroup: s.studyGroup,
    gpa: s.gpa ?? null,
    academicStanding: s.academicStanding,
    completedHours: s.completedHours,
    enrollmentStatus: s.enrollmentStatus,
    advisingReasons: s.advisingReasons ?? [],
    advisor: advisor
      ? { _id: advisor._id, fullName: advisor.fullName, email: advisor.email, inAdvisingSystem: Boolean(advisor.advisor?.inAdvisingSystem) }
      : null,
    // Derived from completed workflow actions (never edited from a form).
    workflow: {
      status: s.workflow?.status ?? null,
      blockingStep: s.workflow?.blockingStep ?? null,
      pendingRequestTypes: s.workflow?.pendingRequestTypes ?? [],
      updatedAt: s.workflow?.updatedAt ?? u.updatedAt ?? null,
    },
  };
};

/** Req 14's preserved advisor history of one student, newest first. */
export async function advisorHistoryOf(studentUserId) {
  const rows = await AdvisorAssignment.find({ student: studentUserId })
    .sort({ createdAt: -1 })
    .populate('advisor previousAdvisor', 'fullName email')
    .populate('performedBy', 'fullName email role');

  const person = (p) => (p ? { _id: p._id, fullName: p.fullName, email: p.email, ...(p.role && { role: p.role }) } : null);
  return rows.map((r) => ({
    _id: r._id,
    action: r.action,
    advisor: person(r.advisor),
    previousAdvisor: person(r.previousAdvisor),
    performedBy: person(r.performedBy),
    reason: r.reason ?? null,
    createdAt: r.createdAt,
  }));
}
