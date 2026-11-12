import mongoose from 'mongoose';
import {
  User,
  SwapRequest,
  SlotChangeRequest,
  ExtraHoursRequest,
  MandatoryRemovalRequest,
  ExitExamRequest,
  GraduationPlan,
  SWAP_STATUSES,
  SLOT_CHANGE_STATUSES,
  SETTLEMENT_STATUSES,
} from '../models/index.js';
import { ROLES, STUDENT_TYPES, NORMAL_WORKFLOW_STATUSES, ADVISING_WORKFLOW_STATUSES } from '../constants/enums.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { escapeRegex, paging, toArray } from '../utils/query.js';

/**
 * MODULE 1 (Sprint 2), req 122: the Coordinator's pending-work dashboard.
 * Every student's workflow status, blocking step and the requests still awaiting action, grouped by student type,
 * request type and Advisor.
 *  - Workflow status and blocking step are the ones the other modules derive from completed actions
 *    (User.student.workflow). This file only READS them; nobody can overwrite them from here.
 *    An advising student with no status yet has completed no action, so they are "Not Started".
 *  - "Awaiting action" is counted live from each request collection, so it is always up to date.
 * Only the Module 1 owner edits this file.
 */

/** The request kinds shown on the dashboard, who must act next, and how to find the open ones. */
export const AWAITING_TYPES = [
  {
    type: 'swap',
    label: 'Group swap',
    studentType: STUDENT_TYPES.NORMAL,
    waitingOn: 'Another student',
    model: SwapRequest,
    match: { status: SWAP_STATUSES.OPEN },
  },
  {
    type: 'slot_change',
    label: 'Slot change',
    studentType: STUDENT_TYPES.ADVISING,
    waitingOn: 'Advisor / Coordinator',
    model: SlotChangeRequest,
    match: { status: SLOT_CHANGE_STATUSES.PENDING },
  },
  {
    type: 'mandatory_removal',
    label: 'Mandatory-course removal',
    studentType: STUDENT_TYPES.ADVISING,
    waitingOn: 'Coordinator',
    model: MandatoryRemovalRequest,
    match: { status: 'Pending' },
  },
  {
    type: 'extra_hours',
    label: 'Extra hours approval',
    studentType: STUDENT_TYPES.ADVISING,
    waitingOn: 'Coordinator',
    model: ExtraHoursRequest,
    match: { status: 'pending' },
  },
  {
    type: 'payment_choice',
    label: 'Extra hours settlement',
    studentType: STUDENT_TYPES.ADVISING,
    waitingOn: 'Student',
    model: ExtraHoursRequest,
    match: { status: 'approved', settlementStatus: SETTLEMENT_STATUSES.AWAITING_CHOICE },
  },
  {
    type: 'exit_exam',
    label: 'Exit exam',
    studentType: STUDENT_TYPES.ADVISING,
    waitingOn: 'Coordinator',
    model: ExitExamRequest,
    match: { status: 'Pending' },
  },
  {
    type: 'graduation_plan',
    label: 'Graduation plan',
    studentType: STUDENT_TYPES.ADVISING,
    waitingOn: 'Coordinator',
    model: GraduationPlan,
    match: { status: 'Submitted' },
  },
];
const AWAITING_BY_TYPE = new Map(AWAITING_TYPES.map((t) => [t.type, t]));
const NO_ADVISOR = 'none';

/** { studentId(string) -> { type -> count } } for every request type that awaits action. */
async function awaitingByStudent() {
  const counts = await Promise.all(
    AWAITING_TYPES.map((t) => t.model.aggregate([{ $match: t.match }, { $group: { _id: '$student', count: { $sum: 1 } } }]))
  );
  const out = new Map();
  counts.forEach((rows, i) => {
    const { type } = AWAITING_TYPES[i];
    for (const row of rows) {
      if (!row._id) continue;
      const key = String(row._id);
      if (!out.has(key)) out.set(key, {});
      out.get(key)[type] = row.count;
    }
  });
  return out;
}

/** Status shown for a student: the derived one, or "Not Started" for an advising student nobody has acted on yet. */
function derivedStatus(s) {
  const status = s.workflow?.status ?? null;
  if (status) return status;
  return s.studentType === STUDENT_TYPES.ADVISING ? 'Not Started' : null;
}

function rowOf(u, awaiting) {
  const s = u.student;
  const advisor = s.assignedAdvisor && typeof s.assignedAdvisor === 'object' ? s.assignedAdvisor : null;
  const open = awaiting.get(String(u._id)) ?? {};
  const pendingRequests = Object.entries(open).map(([type, count]) => ({
    type,
    label: AWAITING_BY_TYPE.get(type).label,
    waitingOn: AWAITING_BY_TYPE.get(type).waitingOn,
    count,
  }));
  return {
    _id: u._id,
    fullName: u.fullName,
    email: u.email,
    studentId: s.studentId,
    studentType: s.studentType,
    major: s.major,
    currentSemester: s.currentSemester,
    advisor: advisor ? { _id: advisor._id, fullName: advisor.fullName, email: advisor.email } : null,
    status: derivedStatus(s),
    blockingStep: s.workflow?.blockingStep ?? null,
    updatedAt: s.workflow?.updatedAt ?? null,
    pendingRequests,
    pendingCount: pendingRequests.reduce((n, p) => n + p.count, 0),
  };
}

/** Groups for the summary cards, computed from the rows that match the current filters. */
function summarize(rows) {
  const byStudentType = Object.values(STUDENT_TYPES).map((type) => {
    const ofType = rows.filter((r) => r.studentType === type);
    const statuses = new Map();
    for (const r of ofType) statuses.set(r.status ?? 'No status yet', (statuses.get(r.status ?? 'No status yet') ?? 0) + 1);
    return {
      studentType: type,
      students: ofType.length,
      blocked: ofType.filter((r) => r.blockingStep).length,
      withPending: ofType.filter((r) => r.pendingCount > 0).length,
      statuses: [...statuses].map(([status, count]) => ({ status, count })).sort((a, b) => b.count - a.count),
    };
  });

  const byRequestType = AWAITING_TYPES.map((t) => {
    const holders = rows.filter((r) => r.pendingRequests.some((p) => p.type === t.type));
    return {
      type: t.type,
      label: t.label,
      waitingOn: t.waitingOn,
      studentType: t.studentType,
      requests: holders.reduce((n, r) => n + r.pendingRequests.find((p) => p.type === t.type).count, 0),
      students: holders.length,
    };
  });

  const advisors = new Map();
  for (const r of rows) {
    if (r.studentType !== STUDENT_TYPES.ADVISING) continue;
    const key = r.advisor ? String(r.advisor._id) : NO_ADVISOR;
    if (!advisors.has(key)) advisors.set(key, { advisor: r.advisor, students: 0, blocked: 0, withPending: 0, requests: 0, statuses: {} });
    const g = advisors.get(key);
    g.students += 1;
    if (r.blockingStep) g.blocked += 1;
    if (r.pendingCount) g.withPending += 1;
    g.requests += r.pendingCount;
    g.statuses[r.status] = (g.statuses[r.status] ?? 0) + 1;
  }
  const byAdvisor = [...advisors.values()]
    .map((g) => ({ ...g, statuses: Object.entries(g.statuses).map(([status, count]) => ({ status, count })) }))
    .sort((a, b) => (a.advisor ? 0 : -1) - (b.advisor ? 0 : -1) || b.requests - a.requests || b.students - a.students);

  return {
    students: rows.length,
    blocked: rows.filter((r) => r.blockingStep).length,
    withPending: rows.filter((r) => r.pendingCount > 0).length,
    requests: rows.reduce((n, r) => n + r.pendingCount, 0),
    byStudentType,
    byRequestType,
    byAdvisor,
  };
}

/**
 * GET /api/auth/pending-work?search=&studentType=&status=&advisor=&requestType=&attention=&page=&limit=
 *   search       student ID, name or email
 *   studentType  normal | advising
 *   status       workflow status(es)
 *   advisor      Advisor user id(s), or "none" = advising students without an advisor
 *   requestType  has an open request of these types (swap, slot_change, mandatory_removal, extra_hours,
 *                payment_choice, exit_exam, graduation_plan)
 *   attention    "blocked" = has a blocking step, "pending" = has a request awaiting action
 * Returns { items, total, page, limit, summary, options }. Rows needing attention come first.
 */
export const pendingWork = asyncHandler(async (req, res) => {
  const q = req.query;
  const { page, limit, skip } = paging(q, { defaultLimit: 20 });

  const filter = { role: ROLES.STUDENT, isActive: true };
  const search = String(q.search ?? '').trim();
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ 'student.studentId': rx }, { fullName: rx }, { email: rx }];
  }

  const types = toArray(q.studentType);
  if (types) {
    if (types.some((t) => !Object.values(STUDENT_TYPES).includes(t))) throw new ApiError(400, 'Invalid student type');
    filter['student.studentType'] = { $in: types };
  }

  const advisorIds = toArray(q.advisor);
  if (advisorIds) {
    const ids = advisorIds.filter((a) => a !== NO_ADVISOR);
    if (ids.some((a) => !mongoose.isValidObjectId(a))) throw new ApiError(400, 'Invalid advisor id');
    const or = [];
    if (ids.length) or.push({ 'student.assignedAdvisor': { $in: ids.map((a) => new mongoose.Types.ObjectId(a)) } });
    if (advisorIds.includes(NO_ADVISOR)) {
      or.push({ 'student.studentType': STUDENT_TYPES.ADVISING, 'student.assignedAdvisor': null });
    }
    filter.$and = [...(filter.$and ?? []), { $or: or }];
  }

  const statuses = toArray(q.status);
  const allStatuses = [...NORMAL_WORKFLOW_STATUSES, ...ADVISING_WORKFLOW_STATUSES];
  if (statuses?.some((s) => !allStatuses.includes(s))) throw new ApiError(400, 'Invalid workflow status');

  const requestTypes = toArray(q.requestType);
  if (requestTypes?.some((t) => !AWAITING_BY_TYPE.has(t))) throw new ApiError(400, 'Invalid request type');

  const attention = toArray(q.attention);
  if (attention?.some((a) => !['blocked', 'pending'].includes(a))) throw new ApiError(400, 'Invalid attention filter');

  const [users, awaiting, advisorOptions] = await Promise.all([
    User.find(filter)
      .select('fullName email student.studentId student.studentType student.major student.currentSemester student.assignedAdvisor student.workflow')
      .populate('student.assignedAdvisor', 'fullName email')
      .lean(),
    awaitingByStudent(),
    User.find({ role: ROLES.ADVISOR }).select('fullName email advisor.inAdvisingSystem').sort({ fullName: 1 }).lean(),
  ]);

  let rows = users.map((u) => rowOf(u, awaiting));
  if (statuses) rows = rows.filter((r) => statuses.includes(r.status));
  if (requestTypes) rows = rows.filter((r) => r.pendingRequests.some((p) => requestTypes.includes(p.type)));
  if (attention) {
    rows = rows.filter(
      (r) => (attention.includes('blocked') && r.blockingStep) || (attention.includes('pending') && r.pendingCount > 0)
    );
  }

  rows.sort(
    (a, b) =>
      b.pendingCount - a.pendingCount ||
      Number(Boolean(b.blockingStep)) - Number(Boolean(a.blockingStep)) ||
      String(a.studentId).localeCompare(String(b.studentId))
  );

  res.json({
    items: rows.slice(skip, skip + limit),
    total: rows.length,
    page,
    limit,
    summary: summarize(rows),
    options: {
      statuses: { normal: NORMAL_WORKFLOW_STATUSES, advising: ADVISING_WORKFLOW_STATUSES },
      requestTypes: AWAITING_TYPES.map(({ type, label, waitingOn, studentType }) => ({ type, label, waitingOn, studentType })),
      advisors: advisorOptions.map((a) => ({ _id: a._id, fullName: a.fullName, email: a.email, inAdvisingSystem: Boolean(a.advisor?.inAdvisingSystem) })),
    },
  });
});
