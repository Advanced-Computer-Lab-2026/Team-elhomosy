import { scheduleStepLinks } from '../../m09-schedules/components/StudentScheduleSteps';

/**
 * MODULE 5: where an advising student's schedule goes next, the SAME rule for the Advising students list ("Continue")
 * and the student's page (the schedule box). Read only from data the pages already load:
 *   student   { _id, advisor, workflow }                 (GET /advisors/students)
 *   schedule  { status, courseCount } or null              (GET /schedules/advising-schedules, current term)
 *   draft     { courseCount, completeCourses } or null     (GET /offerings/drafts, drafts only)
 * -> { label, step: 0-2 | null, to?, create? (start the draft first), disabled? (reason), view? (read-only) }
 */
export function continueAction({ student, schedule, draft, userId, role }) {
  const links = scheduleStepLinks({ studentId: student._id });
  if (!student.advisor) return { label: 'Start schedule', step: 0, disabled: 'Coordinator must assign an advisor first' };
  // another advisor's student: only their page, read-only (the schedule APIs answer 403)
  if (role === 'advisor' && student.advisor._id !== userId) return { label: 'View', step: null, to: `/advising-students/${student._id}`, view: true };
  if (!schedule) return { label: 'Start schedule', step: 0, to: links[0], create: true };
  if (schedule.status === 'draft') {
    const courses = draft?.courseCount ?? schedule.courseCount ?? 0;
    if (courses === 0) return { label: 'Choose courses', step: 0, to: links[0] };
    const complete = draft ? draft.completeCourses >= draft.courseCount : false;
    if (!complete) return { label: 'Assign groups', step: 1, to: links[1] };
    return { label: 'Review', step: 2, to: links[2] };
  }
  if (schedule.status === 'processed') return { label: 'View', step: 2, to: links[2], view: true };
  return { label: 'Review', step: 2, to: links[2] }; // ready for review, change request pending, pending approval, ready to process
}

/** Is the next step the advisor's? (no schedule yet, or a blocking step that starts with "Advisor must") */
export const isAdvisorsTurn = (student, schedule) => !schedule || /^advisor must/i.test(student.workflow?.blockingStep ?? '');

/**
 * The Advising students list's "Your next step": an action ONLY when the next step belongs to the viewer
 * (an Advisor: their own students; the Coordinator: any student). Everything else: null (an empty cell).
 * -> { label, to? , create? (start the draft first), assign? (Coordinator: assign an advisor) } | { needsAdvisor } | null
 */
export function viewerNextStep({ student, schedule, draft, userId, role }) {
  const links = scheduleStepLinks({ studentId: student._id });
  if (!student.advisor) return role === 'coordinator' ? { label: 'Assign advisor', assign: true } : { needsAdvisor: true };
  if (role === 'advisor' && student.advisor._id !== userId) return null; // another advisor's student
  const status = student.workflow?.status ?? '';
  if (status === 'Change Request Pending') {
    return { label: 'Review request', to: `/slot-change-requests?${new URLSearchParams({ status: 'pending', search: student.studentId ?? '' })}` };
  }
  if (status === 'Ready to Process') return { label: 'Process', to: links[2] };
  if (!schedule) return { label: 'Start schedule', to: links[0], create: true };
  if (schedule.status !== 'draft') return null; // waiting on the student / coordinator, or processed
  const courses = draft?.courseCount ?? schedule.courseCount ?? 0;
  if (courses === 0) return { label: 'Choose courses', to: links[0] };
  const complete = draft ? draft.completeCourses >= draft.courseCount : false;
  if (!complete) return { label: 'Assign groups', to: links[1] };
  return { label: 'Mark ready', to: links[2] };
}
