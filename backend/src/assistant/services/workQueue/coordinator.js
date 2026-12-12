import { ExtraHoursRequest, MandatoryRemovalRequest, ExitExamRequest, GraduationPlan, SlotChangeRequest } from '../../../models/index.js';
import { AWAITING_TYPES } from '../../../controllers/m01-dashboard.controller.js';
import { priorityOf, sortItems } from './priority.js';

/**
 * Hey Slotify work queues (Person B): what is waiting for the Coordinator's decision.
 * READ-ONLY: this file only reads the database (find + lean), it never changes anything.
 *
 * "Waiting" uses the same rules as the pending-work dashboard (req 122, AWAITING_TYPES in
 * controllers/m01-dashboard.controller.js), so the numbers always match the dashboard and the sidebar.
 */

/** The item types of this queue (for the ?type= filter of GET /api/work-queue). */
export const COORDINATOR_TYPES = ['slot_change', 'removal', 'extra_hours', 'graduation_plan', 'exit_exam'];

/** The dashboard's rule for "waiting" of one request type, e.g. { status: 'pending' } for extra hours. */
const waitingRule = (type) => AWAITING_TYPES.find((t) => t.type === type).match;

const STUDENT_FIELDS = 'fullName student.studentId';
/** Every query of this queue reads at most this many requests per type (far above what is expected to wait). */
export const QUERY_CAP = 500;
const studentText = (s) => (s ? `${s.fullName} (${s.student?.studentId ?? 'no ID'})` : 'Unknown student');
/** The student as the assistant's WorkItem shape expects it (contracts.js): { _id, name, studentId }. */
const studentRef = (s) => (s ? { _id: String(s._id), name: s.fullName, studentId: s.student?.studentId ?? null } : null);
const egp = (n) => `EGP ${Number(n ?? 0).toLocaleString('en-US')}`;

// ---------------------------------------------------------------- extra hours (reqs 84-87)

/** One pending extra-hours request -> one work item. */
export function extraHoursItem(r, now = new Date()) {
  const hours = (r.courses ?? []).reduce((sum, c) => sum + (c.creditHours ?? 0), 0);
  const waitingSince = r.createdAt;
  const { priority, reason, waitingDays } = priorityOf({ waitingSince }, now);
  return {
    id: `extra_hours:${r._id}`,
    type: 'extra_hours',
    title: `Decide extra hours ${r.reference ?? ''}`.trim(),
    detail: `${studentText(r.student)} · ${hours} h · ${egp(r.amount)} · requested by ${r.advisor?.fullName ?? 'an advisor'}`,
    student: studentRef(r.student),
    advisorName: r.advisor?.fullName ?? null, // who sent it (coordinator_pending_decisions filters on it)
    reference: r.reference ?? null,
    waitingSince,
    waitingDays,
    dueDate: null,
    priority,
    reason,
    link: { label: 'Open request', to: `/extra-hours-requests?open=${r._id}` },
  };
}

async function extraHoursItems(now) {
  const requests = await ExtraHoursRequest.find(waitingRule('extra_hours'), 'reference amount courses.creditHours student advisor createdAt')
    .limit(QUERY_CAP)
    .populate('student', STUDENT_FIELDS)
    .populate('advisor', 'fullName')
    .lean();
  return requests.map((r) => extraHoursItem(r, now));
}

// ---------------------------------------------------------------- mandatory-course removals (reqs 65-69)

// The same words the Removals page shows (frontend/src/modules/m09-schedules/removalRequests.js).
// Copied, because the backend cannot import frontend files: keep the two lists the same.
const REMOVAL_REASON_LABELS = {
  wrong_designation_makeup: 'Wrong designation (makeup eligibility)',
  deferral_over_157_hours: 'Deferral: over 157 hours',
  deferral_restricted_pair: 'Deferral: restricted course pair',
  other: 'Other reason',
};

/** One pending removal request -> one work item. */
export function removalItem(r, now = new Date()) {
  const waitingSince = r.createdAt;
  const { priority, reason, waitingDays } = priorityOf({ waitingSince }, now);
  return {
    id: `removal:${r._id}`,
    type: 'removal',
    title: `Decide removal of ${r.courseCode}`,
    detail: `${studentText(r.student)} · ${REMOVAL_REASON_LABELS[r.reasonType] ?? r.reasonType} · requested by ${r.advisor?.fullName ?? 'an advisor'}`,
    student: studentRef(r.student),
    advisorName: r.advisor?.fullName ?? null, // who sent it (coordinator_pending_decisions filters on it)
    reference: r.courseCode,
    waitingSince,
    waitingDays,
    dueDate: null,
    priority,
    reason,
    link: { label: 'Open request', to: `/removal-requests?open=${r._id}` },
  };
}

async function removalItems(now) {
  const requests = await MandatoryRemovalRequest.find(waitingRule('mandatory_removal'), 'courseCode reasonType student advisor createdAt')
    .limit(QUERY_CAP)
    .populate('student', STUDENT_FIELDS)
    .populate('advisor', 'fullName')
    .lean();
  return requests.map((r) => removalItem(r, now));
}

// ---------------------------------------------------------------- exit exams (reqs 108, 109)

// The same words the Exit exams page shows (frontend/src/modules/m10-academic/components/ExitExamTriage.jsx).
// Copied, because the backend cannot import frontend files: keep the two lists the same.
const EXIT_EXAM_REASON_LABELS = {
  not_offered: 'The course is not offered in the next terms',
  no_valid_placement: 'No valid placement remains before graduation',
};

/** One pending exit-exam request -> one work item. */
export function exitExamItem(r, now = new Date()) {
  const waitingSince = r.createdAt;
  const { priority, reason, waitingDays } = priorityOf({ waitingSince }, now);
  const why = r.reasonType ? ` · ${EXIT_EXAM_REASON_LABELS[r.reasonType] ?? r.reasonType}` : ''; // older requests may have no reason type
  return {
    id: `exit_exam:${r._id}`,
    type: 'exit_exam',
    title: `Decide exit exam for ${r.courseCode}`,
    detail: `${studentText(r.student)}${why} · requested by ${r.advisor?.fullName ?? 'an advisor'}`,
    student: studentRef(r.student),
    advisorName: r.advisor?.fullName ?? null, // who sent it (coordinator_pending_decisions filters on it)
    reference: r.courseCode,
    waitingSince,
    waitingDays,
    dueDate: null,
    priority,
    reason,
    link: { label: 'Open request', to: `/exit-exams?open=${r._id}` },
  };
}

async function exitExamItems(now) {
  const requests = await ExitExamRequest.find(waitingRule('exit_exam'), 'courseCode reasonType student advisor createdAt')
    .limit(QUERY_CAP)
    .populate('student', STUDENT_FIELDS)
    .populate('advisor', 'fullName')
    .lean();
  return requests.map((r) => exitExamItem(r, now));
}

// ---------------------------------------------------------------- graduation plans (reqs 110-113)

/** One submitted graduation plan -> one work item. */
export function graduationPlanItem(p, now = new Date()) {
  // A plan can stay a private draft for weeks: it waits on the Coordinator only from the moment it was submitted.
  const waitingSince = p.submittedAt ?? p.updatedAt ?? p.createdAt;
  const { priority, reason, waitingDays } = priorityOf({ waitingSince }, now);
  const terms = p.terms ?? [];
  const courses = terms.reduce((sum, t) => sum + (t.plannedCourses?.length ?? 0), 0);
  const last = terms.at(-1);
  const parts = [
    studentText(p.student),
    `${courses} ${courses === 1 ? 'course' : 'courses'} over ${terms.length} ${terms.length === 1 ? 'term' : 'terms'}`,
    ...(last ? [`ends ${last.season} ${last.year}`] : []),
    ...(p.exitExamCourse ? [`exit exam: ${p.exitExamCourse}`] : []),
    `by ${p.advisor?.fullName ?? 'an advisor'}`,
  ];
  return {
    id: `graduation_plan:${p._id}`,
    type: 'graduation_plan',
    title: 'Decide graduation plan',
    detail: parts.join(' · '),
    student: studentRef(p.student),
    advisorName: p.advisor?.fullName ?? null, // who sent it (coordinator_pending_decisions filters on it)
    reference: null,
    waitingSince,
    waitingDays,
    dueDate: null,
    priority,
    reason,
    link: { label: 'Open plan', to: `/graduation-plans?open=${p._id}` },
  };
}

async function graduationPlanItems(now) {
  const plans = await GraduationPlan.find(waitingRule('graduation_plan'), 'student advisor terms exitExamCourse submittedAt updatedAt createdAt')
    .limit(QUERY_CAP)
    .populate('student', STUDENT_FIELDS)
    .populate('advisor', 'fullName')
    .lean();
  return plans.map((p) => graduationPlanItem(p, now));
}

// ---------------------------------------------------------------- slot changes (reqs 43-48)

/**
 * One pending slot-change request -> one work item.
 * Slot changes can be decided by the student's Advisor OR the Coordinator (req 48), so they appear in both queues.
 * They must be decided before the advising deadline, so the term's advising deadline is the item's due date.
 */
export function slotChangeItem(r, now = new Date()) {
  const waitingSince = r.createdAt;
  const dueDate = r.term?.advisingDeadline ?? null;
  const { priority, reason, waitingDays } = priorityOf({ waitingSince, dueDate }, now);
  const group = (r.offering?.groups ?? []).find((g) => String(g._id) === String(r.currentGroup));
  const slot = `${r.course?.code ?? 'a course'} ${r.slotType}${group ? ` group ${group.groupNumber}` : ''}`;
  return {
    id: `slot_change:${r._id}`,
    type: 'slot_change',
    title: `Decide slot change for ${slot}`,
    detail: `${studentText(r.student)} · wants to leave ${slot} · ${r.advisor ? `advisor ${r.advisor.fullName} can also decide it` : 'no advisor assigned'}`,
    student: studentRef(r.student),
    advisorName: r.advisor?.fullName ?? null, // who sent it (coordinator_pending_decisions filters on it)
    reference: r.course?.code ?? null,
    waitingSince,
    waitingDays,
    dueDate,
    priority,
    reason,
    link: { label: 'Open request', to: `/slot-change-requests?open=${r._id}` },
  };
}

async function slotChangeItems(now) {
  const requests = await SlotChangeRequest.find(waitingRule('slot_change'), 'student advisor course offering term slotType currentGroup createdAt')
    .limit(QUERY_CAP)
    .populate('student', STUDENT_FIELDS)
    .populate('advisor', 'fullName')
    .populate('course', 'code')
    .populate('offering', 'groups._id groups.groupNumber') // only to show the group number
    .populate('term', 'advisingDeadline')
    .lean();
  return requests.map((r) => slotChangeItem(r, now));
}

// ---------------------------------------------------------------- the whole queue

/**
 * The Coordinator's work queue, most urgent first.
 * Returns { role, generatedAt, counts: { high, normal, low, total }, total, items }
 * (items capped at `limit`; `total` = all of them).
 */
export async function coordinatorQueue({ limit = 50, now = new Date() } = {}) {
  // Each request type is read at the same time (Promise.all), then everything is sorted together.
  const lists = await Promise.all([
    extraHoursItems(now),
    removalItems(now),
    exitExamItems(now),
    graduationPlanItems(now),
    slotChangeItems(now),
  ]);
  const all = sortItems(lists.flat());
  const counts = { high: 0, normal: 0, low: 0, total: all.length };
  for (const item of all) counts[item.priority] += 1;
  return { role: 'coordinator', generatedAt: now.toISOString(), counts, total: all.length, items: all.slice(0, limit) };
}
