import { AcademicRecord, CourseOffering, MandatoryRemovalRequest, SlotChangeRequest, SLOT_CHANGE_STATUSES, ExtraHoursRequest, SETTLEMENT_STATUSES } from '../models/index.js';
import { RESULT_SEASONS, SLOT_TYPES } from '../constants/enums.js';
import { sessionsOverlap } from './offeringRules.js';
import { getCreditAllowance } from '../utils/advising.js';
import { ENTRY_STATE, entryState, linkedRequests, pendingLinkedHours } from './extraHoursEntries.js';
import { checkBachelorCourseLimits, isHumanities } from '../utils/bachelorProject.js'; // Module 10's req 60 rule
import { BACHELOR_PROJECT } from '../controllers/m10-academic.controller.js'; // the ONE bachelor-project credit-hours value (graduation plan too)

/**
 * Req 60: how a schedule with the bachelor project is counted against the allowance (Module 6's totals and validation use this).
 * The project counts with BACHELOR_PROJECT.creditHours; the humanities taken with it do NOT count (an extra-hours request covers
 * them, paid on top). Without the project: { active: false, projectHours: 0, humanitiesIds: [], humanitiesHours: 0 }.
 * courses: the Course documents of the schedule's entries.
 */
export function bachelorCounting(schedule, courses) {
  if (!schedule?.bachelorProject) return { active: false, projectHours: 0, humanitiesIds: [], humanitiesHours: 0 };
  const huma = (courses ?? []).filter((c) => c && isHumanities(c));
  return {
    active: true,
    projectHours: BACHELOR_PROJECT.creditHours,
    humanitiesIds: huma.map((c) => String(c._id)),
    humanitiesHours: huma.reduce((n, c) => n + (c.creditHours ?? 0), 0),
  };
}

/**
 * MODULE 9: the rules of an advising student's schedule lifecycle (reqs 69, 79-82). Only the Module 9 owner edits
 * this file. Used by the Module 9 controllers and the Module 9 seed's self-check.
 *
 *   validateSchedule(schedule)       req 79: every issue that blocks "Ready for Student Review" (80) and processing (81)
 *   processBlockers(schedule)        req 81: pending slot-change requests, unresolved extra hours
 *   mandatoryCandidates(studentId)   failed / unattended courses never passed (same rule as Module 10, req 61)
 *   mandatoryStatus(studentId, code) the same rule for one course (req 68's "Why it's mandatory")
 *
 * All functions accept an optional Mongo `session`, so they can run inside an action's transaction.
 */

// ---------------------------------------------------------------- statuses (StudentSchedule.status and User.student.workflow)

export const SCHEDULE_STATUS = Object.freeze({ DRAFT: 'draft', READY: 'ready_for_review', PROCESSED: 'processed' });
export const SCHEDULE_STATUS_VALUES = Object.values(SCHEDULE_STATUS);

/** What each action writes to student.workflow (values from ADVISING_WORKFLOW_STATUSES in constants/enums.js). */
export const WORKFLOW = Object.freeze({
  READY: { status: 'Ready for Student Review', blockingStep: 'Student is reviewing the schedule' },
  PROCESSED: { status: 'Processed', blockingStep: null },
  REOPENED: { status: 'Reopened', blockingStep: 'Advisor must update the schedule and mark it ready' },
});

export const ISSUE_TYPES = Object.freeze({
  MISSING_SLOT: 'missing_slot',
  UNPUBLISHED: 'unpublished',
  CLASH: 'clash',
  OVER_CAPACITY: 'over_capacity',
  PREREQUISITE: 'prerequisite',
  CREDIT_HOURS: 'credit_hours',
  MISSING_MANDATORY: 'missing_mandatory',
  NO_COURSES: 'no_courses', // an empty draft: nothing to mark ready
  EXTRA_HOURS_REVOKED: 'extra_hours_revoked', // a course whose extra hours were refunded / cancelled is still in a processed schedule (req 102)
  BACHELOR_LIMITS: 'bachelor_limits', // req 60: too many core / humanities / courses with the bachelor project
  BACHELOR_EXTRA_HOURS: 'bachelor_extra_hours', // req 60: a humanities course without an approved extra-hours request
});

// ---------------------------------------------------------------- a draft's blocking step (req 6: derived)

/** The blocking steps of an advising DRAFT (workflow status stays 'Draft'). */
export const DRAFT_STEPS = Object.freeze({
  CHOOSE_COURSES: 'Advisor must choose the courses',
  CHOOSE_GROUPS: 'Advisor must choose the groups',
  MARK_READY: 'Advisor must mark the schedule ready',
});

/**
 * A draft's blocking step, derived from the draft and its validateSchedule issues:
 *   no courses                    -> "Advisor must choose the courses"
 *   courses, a group missing      -> "Advisor must choose the groups"
 *   all groups, other issues left -> "Advisor must fix <n> issue(s) before marking it ready"
 *   all groups, no issues         -> "Advisor must mark the schedule ready"
 */
export function draftBlockingStep(schedule, issues = []) {
  if (!schedule?.entries?.length) return DRAFT_STEPS.CHOOSE_COURSES;
  if (issues.some((i) => i.type === ISSUE_TYPES.MISSING_SLOT)) return DRAFT_STEPS.CHOOSE_GROUPS;
  if (issues.length) return `Advisor must fix ${issues.length} issue${issues.length === 1 ? '' : 's'} before marking it ready`;
  return DRAFT_STEPS.MARK_READY;
}

// ---------------------------------------------------------------- mandatory courses (Module 10's rule)
//
// A compact copy of Module 10's rule (req 61, getMandatoryCandidates in controllers/m10-academic.controller.js):
// a course is a mandatory candidate when it was never passed and its latest attempt is failed or unattended.
// Attempts are ordered like Module 10's placeAttempts: a makeup sits in the makeup section of the season of its
// original failed REGULAR attempt of the same course (first makeup -> same academic year, second makeup -> the year
// before; Summer origin -> Spring makeup; no origin -> Winter makeup). Labels match Module 10's termLabel.
// Keep in sync with Module 10 if its rule changes.

const [WINTER, SPRING, SUMMER, FIRST_MAKEUP, SECOND_MAKEUP] = RESULT_SEASONS;
const SECTIONS = ['winter', 'winter_makeup', 'spring', 'summer', 'spring_makeup']; // order inside one academic year
const SECTION_LABEL = { winter: 'Winter', winter_makeup: 'Winter makeup', spring: 'Spring', summer: 'Summer', spring_makeup: 'Spring makeup' };
const REGULAR_SECTION = { [WINTER]: 'winter', [SPRING]: 'spring', [SUMMER]: 'summer' };
const MAKEUP_KIND = { [FIRST_MAKEUP]: 'first', [SECOND_MAKEUP]: 'second' };
const isFinalFail = (r) => r.status === 'failed' || r.status === 'unattended';

/** "2025/2026" -> "2024/2025" */
function previousYear(academicYear) {
  const [start, end] = academicYear.split('/').map(Number);
  return `${start - 1}/${end - 1}`;
}

/** ONE course's attempts, oldest first, each with its Module 10 label ("Spring makeup (first) 2025/2026"). */
function orderAttempts(records) {
  return records
    .map((r) => {
      let section = REGULAR_SECTION[r.season];
      const makeup = MAKEUP_KIND[r.season] ?? null;
      if (makeup) {
        const originYear = makeup === 'first' ? r.academicYear : previousYear(r.academicYear);
        const origin = records
          .filter((o) => REGULAR_SECTION[o.season] && o.academicYear === originYear && isFinalFail(o))
          .sort((a, b) => SECTIONS.indexOf(REGULAR_SECTION[b.season]) - SECTIONS.indexOf(REGULAR_SECTION[a.season]))[0];
        section = origin?.season === WINTER || !origin ? 'winter_makeup' : 'spring_makeup';
      }
      const label = makeup ? `${SECTION_LABEL[section]} (${makeup}) ${r.academicYear}` : `${r.season} ${r.academicYear}`;
      return { ...r, label, order: Number(r.academicYear.slice(0, 4)) * 10 + SECTIONS.indexOf(section) };
    })
    .sort((a, b) => a.order - b.order);
}

/**
 * The rule applied to one course's records:
 * { isCandidate, result: 'failed' | 'unattended' | null, whenLabel, attempts, history, explanation }
 * history: every attempt, oldest first, as [{ label: "Winter makeup (first) 2025/2026", status }] (the removal page draws it).
 */
function statusFromRecords(records) {
  const attempts = orderAttempts(records);
  const history = attempts.map((a) => ({ label: a.label, status: a.status }));
  const base = { isCandidate: false, result: null, whenLabel: null, attempts: attempts.length, history };
  if (!attempts.length) return { ...base, explanation: "No attempt of this course is on the student's academic record." };

  const passed = attempts.find((a) => a.status === 'passed');
  if (passed) return { ...base, whenLabel: passed.label, explanation: `Passed in ${passed.label}, so it is no longer mandatory.` };

  const latest = attempts.at(-1);
  if (!isFinalFail(latest)) {
    return { ...base, whenLabel: latest.label, explanation: `Currently in progress (${latest.label}), so it is not a mandatory candidate.` };
  }
  const result = latest.status; // 'failed' | 'unattended'
  return {
    isCandidate: true,
    result,
    whenLabel: latest.label,
    attempts: attempts.length,
    history,
    explanation: `${result === 'unattended' ? 'Unattended' : 'Failed'} – ${latest.label}. Failed and unattended courses are mandatory unless an approved removal applies.`,
  };
}

const RECORD_FIELDS = 'courseCode academicYear season status';

/** Req 68: the rule for one course of one student. */
export async function mandatoryStatus(studentId, courseCode, { session = null } = {}) {
  const records = await AcademicRecord.find({ student: studentId, courseCode }, RECORD_FIELDS).session(session).lean();
  return statusFromRecords(records);
}

/** Every mandatory candidate of a student: [{ courseCode, result, whenLabel }], by course code. */
export async function mandatoryCandidates(studentId, { session = null } = {}) {
  const records = await AcademicRecord.find({ student: studentId }, RECORD_FIELDS).session(session).lean();
  const byCourse = new Map();
  for (const r of records) byCourse.set(r.courseCode, [...(byCourse.get(r.courseCode) ?? []), r]);
  const out = [];
  for (const [courseCode, rows] of byCourse) {
    const s = statusFromRecords(rows);
    if (s.isCandidate) out.push({ courseCode, result: s.result, whenLabel: s.whenLabel });
  }
  return out.sort((a, b) => a.courseCode.localeCompare(b.courseCode));
}

// ---------------------------------------------------------------- req 79: validation

const TYPE_LABEL = { lecture: 'lecture', tutorial: 'tutorial', lab: 'lab' };
const FIELD = { lecture: 'lectureGroup', tutorial: 'tutorialGroup', lab: 'labGroup' };
const sameId = (a, b) => a != null && b != null && String(a) === String(b);
const sessionText = (s) => `${s.day} ${s.startTime}-${s.endTime}`;

/**
 * Every validation issue of an advising schedule (req 79). Any issue blocks Ready (80) and Process (81).
 *   schedule  the StudentSchedule (plain object or document): student, term, entries
 *   student   the student's User (needs student.currentSemester and student.academicStanding)
 * Returns {
 *   issues: [{ type, courseCode?, message }]   (ISSUE_TYPES)
 *   notes:  [string]                           (information, never blocking)
 *   totals: { creditHours, allowance, extra, limit }
 *   offerings: Map offeringId -> offering (with course populated), so callers don't load them again
 * }
 */
export async function validateSchedule(schedule, student, { session = null } = {}) {
  const issues = [];
  const add = (type, message, courseCode) => issues.push({ type, ...(courseCode && { courseCode }), message });
  if (!schedule.entries?.length) add(ISSUE_TYPES.NO_COURSES, 'No courses selected');

  const offeringIds = schedule.entries.map((e) => e.offering?._id ?? e.offering);
  const [offeringList, passedCodes, candidates, approvedRemovals] = await Promise.all([
    CourseOffering.find({ _id: { $in: offeringIds } })
      .populate('course', 'code name creditHours prerequisites courseType')
      .session(session)
      .lean(),
    AcademicRecord.distinct('courseCode', { student: student._id, status: 'passed' }).session(session),
    mandatoryCandidates(student._id, { session }),
    MandatoryRemovalRequest.distinct('courseCode', { student: student._id, term: schedule.term?._id ?? schedule.term, status: 'Approved' }).session(session),
  ]);
  const offerings = new Map(offeringList.map((o) => [String(o._id), o]));
  const passed = new Set(passedCodes);

  // Per course: published, slots, capacity, prerequisites. Collect the chosen groups for the clash check.
  const chosen = []; // { label, sessions }
  let creditHours = 0;
  const codesInSchedule = new Set();
  const bachelor = bachelorCounting(schedule, schedule.entries.map((e) => offerings.get(String(e.offering?._id ?? e.offering))?.course)); // req 60
  for (const entry of schedule.entries) {
    const offering = offerings.get(String(entry.offering?._id ?? entry.offering));
    if (!offering) {
      add(ISSUE_TYPES.UNPUBLISHED, 'A course in this schedule has an offering that no longer exists');
      continue;
    }
    const code = offering.course.code;
    codesInSchedule.add(code);
    if (!bachelor.humanitiesIds.includes(String(offering.course._id))) creditHours += offering.course.creditHours ?? 0; // req 60: humanities are paid on top

    if (!offering.isPublished) add(ISSUE_TYPES.UNPUBLISHED, `${code}: the course offering is not published`, code);

    for (const type of SLOT_TYPES) {
      const offered = offering.groups.some((g) => g.type === type);
      const groupId = entry[FIELD[type]];
      if (!groupId) {
        if (offered) add(ISSUE_TYPES.MISSING_SLOT, `${code}: no ${TYPE_LABEL[type]} group is chosen`, code);
        continue;
      }
      const group = offering.groups.find((g) => sameId(g._id, groupId));
      if (!group) {
        add(ISSUE_TYPES.MISSING_SLOT, `${code}: the chosen ${TYPE_LABEL[type]} group no longer exists`, code);
        continue;
      }
      const label = `${code} ${TYPE_LABEL[type]} ${group.groupNumber}`;
      if (group.assignedCount > group.maxCapacity) {
        add(ISSUE_TYPES.OVER_CAPACITY, `${label} is over capacity (${group.assignedCount} of ${group.maxCapacity} seats)`, code);
      }
      chosen.push({ label, code, sessions: group.sessions ?? [] });
    }

    for (const p of offering.course.prerequisites ?? []) {
      if (!passed.has(p)) add(ISSUE_TYPES.PREREQUISITE, `${code} needs ${p}, which the student has not passed`, code);
    }
  }

  // Clashes between any two chosen groups (each pair once, first overlapping session shown).
  for (let i = 0; i < chosen.length; i++) {
    for (let j = i + 1; j < chosen.length; j++) {
      const a = chosen[i];
      const b = chosen[j];
      const s = a.sessions.find((x) => b.sessions.some((y) => sessionsOverlap(x, y)));
      if (s) add(ISSUE_TYPES.CLASH, `${a.label} clashes with ${b.label} (${sessionText(s)})`, a.code);
    }
  }

  // Credit hours (req 79: "allowed or approved credit hours"): the standard allowance + the ACTIVATED extra hours of this term
  // (approved / paid, activatedAt set, not cancelled or refunded; same rule as m06 loadExtraHours). Awaiting payment does not count.
  const allowance = getCreditAllowance(student.student?.currentSemester, student.student?.academicStanding);
  const extraRequests = await ExtraHoursRequest.find({
    student: student._id,
    $or: [{ term: schedule.term?._id ?? schedule.term }, { term: null }],
    status: { $in: ['approved', 'paid'] },
    activatedAt: { $ne: null },
    settlementStatus: { $nin: [SETTLEMENT_STATUSES.CANCELLED, SETTLEMENT_STATUSES.REFUNDED] },
  })
    .session(session)
    .lean();
  // req 60: extra hours that cover a bachelor humanities course are paid on top, so they do not raise the limit
  const extra = extraRequests.reduce(
    (sum, r) => sum + (r.courses ?? []).filter((c) => !bachelor.humanitiesIds.includes(String(c.course))).reduce((s, c) => s + (c.creditHours ?? 0), 0),
    0
  );
  creditHours += bachelor.projectHours; // req 60: the project counts with its credit hours (Module 10's constant)
  // A course added with its extra-hours request (services/extraHoursEntries.js) is covered by that request while it is
  // pending (waiting for the Coordinator, awaiting the payment choice, or its payment failed): the draft can be marked
  // Ready with it (req 80, its groups are assigned), and processBlockers stops processing until it is settled (req 81).
  // (bachelor humanities hours are left out here too: they don't count in creditHours)
  const linked = await linkedRequests(schedule.entries, { session });
  const pendingExtra = pendingLinkedHours(schedule.entries, linked, bachelor.humanitiesIds);
  const limit = allowance + extra + pendingExtra;
  if (creditHours > limit) {
    add(
      ISSUE_TYPES.CREDIT_HOURS,
      extra + pendingExtra > 0
        ? `${creditHours} credit hours; the limit is ${limit} (${allowance} allowance + ${extra + pendingExtra} extra)`
        : `${creditHours} credit hours, over the allowance of ${allowance} for this student`,
    );
  }
  // A processed schedule keeps the course of a refunded / cancelled request until it is reopened with a reason (req 82)
  for (const entry of schedule.entries) {
    if (entryState(entry, linked) !== ENTRY_STATE.GONE) continue;
    const offering = offerings.get(String(entry.offering?._id ?? entry.offering));
    const code = offering?.course?.code ?? 'A course';
    const r = linked.get(String(entry.extraHoursRequest?._id ?? entry.extraHoursRequest));
    add(ISSUE_TYPES.EXTRA_HOURS_REVOKED, `${code}: its extra hours (${r?.reference ?? 'the request'}) were revoked. Reopen the schedule and remove it`, code);
  }

  // Req 60: with the bachelor project, at most 2 core + 2 humanities (4 courses), and every humanities course is extra hours:
  // it needs an approved (or paid) extra-hours request that names it. A pending / unpaid one is a process blocker (processBlockers).
  if (schedule.bachelorProject) {
    const courses = schedule.entries.map((e) => offerings.get(String(e.offering?._id ?? e.offering))?.course).filter(Boolean);
    for (const message of checkBachelorCourseLimits(courses)) add(ISSUE_TYPES.BACHELOR_LIMITS, message);
    const humanities = courses.filter(isHumanities);
    if (humanities.length) {
      const approved = await ExtraHoursRequest.find({
        student: student._id,
        $or: [{ term: schedule.term?._id ?? schedule.term }, { term: null }],
        status: { $in: ['approved', 'paid'] },
        settlementStatus: { $nin: [SETTLEMENT_STATUSES.CANCELLED, SETTLEMENT_STATUSES.REFUNDED] },
      })
        .session(session)
        .select('courses.course')
        .lean();
      const covered = new Set(approved.flatMap((r) => (r.courses ?? []).map((c) => String(c.course))));
      for (const c of humanities) {
        if (!covered.has(String(c._id))) {
          add(ISSUE_TYPES.BACHELOR_EXTRA_HOURS, `${c.code} is a humanities course taken with the bachelor project, so it needs an approved extra-hours request`, c.code);
        }
      }
    }
  }

  // Missing mandatory: a candidate with a PUBLISHED offering this term, not in the schedule, no approved removal this term.
  const missing = candidates.filter((c) => !codesInSchedule.has(c.courseCode) && !approvedRemovals.includes(c.courseCode));
  if (missing.length) {
    const termId = schedule.term?._id ?? schedule.term;
    const published = await CourseOffering.find({ term: termId, isPublished: true })
      .populate('course', 'code')
      .session(session)
      .lean();
    const offeredCodes = new Set(published.map((o) => o.course?.code));
    for (const c of missing) {
      if (!offeredCodes.has(c.courseCode)) continue;
      const result = c.result === 'unattended' ? 'Unattended' : 'Failed';
      add(ISSUE_TYPES.MISSING_MANDATORY, `${c.courseCode} is mandatory (${result} – ${c.whenLabel}) and is not in the schedule`, c.courseCode);
    }
  }

  return {
    issues,
    notes: ['Paid or deferred extra hours count toward the limit; a course added with a pending extra-hours request is covered by it until it is settled (processing waits for that).'],
    totals: { creditHours, allowance, extra, pendingExtra, limit, ...(bachelor.active && { bachelor: { season: schedule.bachelorProject.season, projectHours: bachelor.projectHours, humanitiesHours: bachelor.humanitiesHours } }) },
    offerings,
  };
}

// ---------------------------------------------------------------- req 81: what else blocks processing

/**
 * [{ type: 'slot_change' | 'extra_hours', message }]: reasons the schedule can't be processed yet, besides
 * validation issues.
 *  - any slot-change request of this schedule is still pending
 *  - the student has an extra-hours request for this term that is pending, or approved but not settled yet (awaiting
 *    the payment choice, or its payment FAILED). A paid, deferred, refunded or cancelled one no longer blocks, nor one
 *    from another term. Message: "Waiting for the student to settle extra hours (EH-0053)".
 */
export async function processBlockers(schedule, { session = null } = {}) {
  const studentId = schedule.student?._id ?? schedule.student;
  const [pendingSlotChanges, extraHours] = await Promise.all([
    SlotChangeRequest.countDocuments({ schedule: schedule._id, status: SLOT_CHANGE_STATUSES.PENDING }).session(session),
    ExtraHoursRequest.find(
      {
        student: studentId,
        ...(schedule.term && { $and: [{ $or: [{ term: schedule.term._id ?? schedule.term }, { term: null }] }] }),
        $or: [
          { status: 'pending' },
          // approved but not settled: awaiting the payment choice, or the payment failed (req 81)
          { status: 'approved', settlementStatus: { $in: [SETTLEMENT_STATUSES.AWAITING_CHOICE, SETTLEMENT_STATUSES.FAILED, null] } },
        ],
      },
      'reference status'
    )
      .session(session)
      .lean(),
  ]);
  const blockers = [];
  if (pendingSlotChanges) {
    blockers.push({
      type: 'slot_change',
      message: `${pendingSlotChanges} slot-change request${pendingSlotChanges === 1 ? ' is' : 's are'} still pending`,
    });
  }
  for (const r of extraHours) {
    const ref = r.reference ? ` (${r.reference})` : '';
    blockers.push({
      type: 'extra_hours',
      reference: r.reference ?? null,
      message: r.status === 'pending' ? `Waiting for the Coordinator to approve extra hours${ref}` : `Waiting for the student to settle extra hours${ref}`,
    });
  }
  return blockers;
}
