import { User, StudentSchedule } from '../../../models/index.js';
import { ROLES, STUDENT_TYPES } from '../../../constants/enums.js';
import { findCurrentTerm } from '../../../services/termDeadlines.js';
import { priorityOf, sortItems } from './priority.js';

/**
 * Hey Slotify work queues (Person B): what an Advisor has to do for THEIR OWN advising students this term.
 * READ-ONLY. The groups follow the Advising Scheduling page (frontend m05-advisors/journey/queue.js) so the
 * numbers match its sidebar bubble: Choose courses -> Assign groups -> Review & mark ready.
 * Every schedule item is due by the term's advising deadline.
 */

export const ADVISOR_TYPES = ['choose_courses', 'assign_groups', 'mark_ready', 'process', 'slot_change'];

const STUDENT_FIELDS = 'fullName student.studentId student.workflow'; // workflow = { status, blockingStep, updatedAt }

/** The advisor's own, active advising students (Module 5: student.assignedAdvisor). */
function myStudents(advisorId) {
  return User.find(
    { role: ROLES.STUDENT, 'student.studentType': STUDENT_TYPES.ADVISING, 'student.assignedAdvisor': advisorId, isActive: true },
    STUDENT_FIELDS
  ).lean();
}

/** studentId -> { status, courseCount } of each student's advising schedule for the term (no entry = not started). */
async function schedulesOf(studentIds, termId) {
  const rows = await StudentSchedule.find({ student: { $in: studentIds }, term: termId, kind: 'advising' }, 'student status entries.course').lean();
  return new Map(rows.map((s) => [String(s.student), { status: s.status, courseCount: s.entries?.length ?? 0 }]));
}

// "Waiting on others": the workflow statuses where the next move is not the advisor's (queue.js WAITING_META)
const WAITING = {
  'Ready for Student Review': { waitingOn: 'student', detail: 'Student is reviewing the schedule' },
  'Awaiting Payment Choice': { waitingOn: 'student', detail: 'Student must choose how to pay for extra hours' },
  'Deferred to Next Installment': { waitingOn: 'student', detail: 'Extra-hours payment deferred' },
  'Pending Approval': { waitingOn: 'coordinator', detail: 'Coordinator must decide the extra-hours request' },
  'Change Request Pending': { waitingOn: 'coordinator', detail: 'Slot change request is with the Coordinator' },
  Processed: { waitingOn: null, detail: 'Processed' },
};
const ADVISOR_MUST = /^advisor must/i;

/**
 * Where one student sits for their advisor, following the Advising Scheduling page's rules (queue.js placeOf):
 *   { todo: true,  type, detail }       the advisor's next move (counts in the sidebar bubble)
 *   { todo: false, waitingOn, detail }  waiting on the student / the Coordinator, or processed
 * schedule = { status, courseCount } | undefined (no schedule this term). The blocking step is the one the backend
 * derives for every student (services/m09-schedule-rules.js), e.g. "Advisor must choose the groups".
 */
export function placeOf(student, schedule) {
  const status = student.student?.workflow?.status ?? '';
  const step = student.student?.workflow?.blockingStep ?? '';

  if (status === 'Change Request Pending' && ADVISOR_MUST.test(step)) return { todo: true, type: 'slot_change', detail: 'Slot change request to review' };
  if (status === 'Ready to Process') return { todo: true, type: 'process', detail: 'All requests settled: ready to process' };
  if (!schedule) return { todo: true, type: 'choose_courses', detail: 'Not started: no schedule yet this term' };
  if (schedule.status === 'processed') return { todo: false, ...WAITING.Processed };
  if (schedule.status !== 'draft') return { todo: false, ...(WAITING[status] ?? { waitingOn: 'student', detail: 'Student is reviewing the schedule' }) };

  // a draft (a reopened schedule too)
  if (schedule.courseCount === 0) return { todo: true, type: 'choose_courses', detail: 'Draft has no courses yet' };
  if (/choose the groups/i.test(step)) return { todo: true, type: 'assign_groups', detail: 'Groups still missing' };
  const issues = /fix (\d+) issue/i.exec(step);
  if (issues) return { todo: true, type: 'mark_ready', detail: `${issues[1]} ${issues[1] === '1' ? 'issue' : 'issues'} to fix before marking it ready` };
  return { todo: true, type: 'mark_ready', detail: status === 'Reopened' ? 'Reopened: update it and mark it ready' : 'Complete: ready to mark' };
}

const TITLES = {
  choose_courses: 'Choose courses',
  assign_groups: 'Assign groups',
  mark_ready: 'Review and mark ready',
  process: 'Process the schedule',
  slot_change: 'Review the slot change request',
};
const STEPS = { choose_courses: 'courses', assign_groups: 'groups', mark_ready: 'review', process: 'review' }; // the journey step each type opens

/** The button of an item: the journey step, or the student's pending slot-change requests (as the page links them). */
function linkOf(type, student) {
  if (type === 'slot_change') {
    const search = new URLSearchParams({ status: 'pending', search: student.student?.studentId ?? '' });
    return { label: 'Open request', to: `/slot-change-requests?${search}` };
  }
  return { label: 'Open schedule', to: `/advising-scheduling/${student._id}/${STEPS[type]}` };
}

/** One student + their place -> one work item. */
export function scheduleItem(student, place, { dueDate = null, now = new Date() } = {}) {
  const waitingSince = student.student?.workflow?.updatedAt ?? null; // when the workflow last moved
  const { priority, reason, waitingDays } = priorityOf({ waitingSince, dueDate }, now);
  return {
    id: `${place.type}:${student._id}`,
    type: place.type,
    title: `${TITLES[place.type]} for ${student.fullName}`,
    detail: `${student.fullName} (${student.student?.studentId ?? 'no ID'}) · ${place.detail}`,
    student: { _id: String(student._id), name: student.fullName, studentId: student.student?.studentId ?? null },
    reference: null,
    waitingSince,
    waitingDays,
    dueDate,
    priority,
    reason,
    link: linkOf(place.type, student),
  };
}

/**
 * The Advisor's work queue, most urgent first.
 * Returns { role, generatedAt, counts: { high, normal, low, total }, total, items, waiting, students }
 *   items = the advisor's to-dos (capped at `limit`), waiting = students waiting on someone else, students = how many in all.
 */
export async function advisorQueue({ advisorId, limit = 50, now = new Date() }) {
  const term = await findCurrentTerm();
  const students = await myStudents(advisorId);
  const schedules = term ? await schedulesOf(students.map((s) => s._id), term._id) : new Map();
  const dueDate = term?.advisingDeadline ?? null;

  const items = [];
  const waiting = []; // not the advisor's move: answers "who am I waiting on?"
  for (const s of students) {
    const place = placeOf(s, schedules.get(String(s._id)));
    if (place.todo) items.push(scheduleItem(s, place, { dueDate, now }));
    else waiting.push({ student: { _id: String(s._id), name: s.fullName, studentId: s.student?.studentId ?? null }, waitingOn: place.waitingOn, detail: place.detail });
  }
  const all = sortItems(items);
  const counts = { high: 0, normal: 0, low: 0, total: all.length };
  for (const item of all) counts[item.priority] += 1;
  return { role: 'advisor', generatedAt: now.toISOString(), counts, total: all.length, items: all.slice(0, limit), waiting, students: students.length };
}
