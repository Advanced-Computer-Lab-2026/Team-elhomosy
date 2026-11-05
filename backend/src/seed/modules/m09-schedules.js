import { User } from '../../models/User.js';
import { AcademicRecord } from '../../models/AcademicRecord.js';
import { CourseOffering } from '../../models/CourseOffering.js';
import { StudentSchedule } from '../../models/StudentSchedule.js';
import { MandatoryRemovalRequest } from '../../models/MandatoryRemovalRequest.js';
import { ExtraHoursRequest } from '../../models/ExtraHoursRequest.js';
import { ScheduleActivity, SCHEDULE_ACTIONS } from '../../models/ScheduleActivity.js';
import { ROLES, SLOT_TYPES } from '../../constants/enums.js';
import { assignSlot } from '../../services/seats.js';
import { sessionsOverlap } from '../../services/offeringRules.js';
import { logActivity } from '../../utils/activity.js';
import { getCreditAllowance } from '../../utils/advising.js';

/**
 * MODULE 9 SEED. Only the Module 9 owner edits this file.
 * ctx = { users, advisors, advisingStudents, normalStudents, admin, coordinator, courses, courseByCode, terms, currentTerm }
 *  1. Advising schedules for the schedule lifecycle (reqs 31-33, 49, 79-82), see seedAdvisingSchedules.
 *  2. Mandatory-course removal requests for the Coordinator's review pages (reqs 65-69), see seedRemovalRequests.
 *  3. One unresolved extra-hours request that blocks processing (req 81), see seedExtraHours.
 * Runs after Module 10 (AcademicRecord rows exist) and BEFORE Module 7's slot-change seed, which skips any student
 * who already has a schedule: so this file only uses students Module 7 doesn't (Seif, Farida, Mostafa).
 */
export default async function seedM09(ctx) {
  await seedAdvisingSchedules(ctx);
  await seedRemovalRequests(ctx);
  await seedExtraHours(ctx);
}

// ---------------------------------------------------------------- advising schedules (reqs 79-82)

/**
 * Three advising schedules for the current term. Every seat is taken through services/seats.js.
 *  - Seif Abdelrahman: PROCESSED, version 1, workflow "Processed", one "processed" activity entry by his advisor.
 *    Valid (no prerequisites, none of his failed courses is offered, 10 h): reopen (82), then ready and process again.
 *  - Farida Mostafa: a complete, valid DRAFT (ELCT 301 with lecture, tutorial and lab): ready (80) -> process (81) -> reopen (82).
 *    Her failed CSEN 202 has no offering this term, so it is not a missing mandatory course.
 *  - Mostafa Gamal: a DRAFT with deliberate issues for req 79 (he has no advisor, so only the Coordinator acts on it):
 *      DMET 703       prerequisite DMET 603 not passed
 *      CSEN 503       offering not published, and no groups chosen (missing slots)
 *      MATH 501       its tutorial is chosen to clash with one of his other groups
 *      7 courses      33 credit hours, over his 30-hour allowance (semester 5, good standing)
 *    Missing mandatory courses and over-capacity groups have no seed case: no failed course has a published
 *    offering this term, and services/seats.js never lets a group go over capacity.
 * Module 7's seed adds the other cases: drafts with missing slots (Hamza, Rana) and ready-for-review schedules with
 * (Youssef, Ali) and without (Malak, Jana) pending slot-change requests.
 */
const SCHEDULES = [
  {
    student: 'Seif Abdelrahman',
    status: 'processed',
    workflow: { status: 'Processed', blockingStep: null },
    courses: [{ code: 'CSEN 501' }, { code: 'MATH 501' }],
  },
  {
    student: 'Farida Mostafa',
    status: 'draft',
    workflow: { status: 'Draft', blockingStep: 'Advisor must mark the schedule ready' },
    courses: [{ code: 'ELCT 301' }],
  },
  {
    student: 'Mostafa Gamal',
    status: 'draft',
    workflow: { status: 'Draft', blockingStep: null }, // null = keep "Coordinator must assign an advisor"
    allowClashes: true,
    courses: [
      { code: 'CSEN 501' },
      { code: 'CSEN 701' },
      { code: 'CSEN 703' },
      { code: 'ELCT 301' },
      { code: 'DMET 703' },
      { code: 'MATH 501', clash: 'tutorial' }, // this group is picked to overlap one he already has
      { code: 'CSEN 503', slots: [] }, // unpublished, nothing chosen
    ],
  },
];

/** Every session of the groups chosen so far, for clash checks. */
const sessionsOf = (groups) => groups.flatMap((g) => g.sessions);

/**
 * A group of `type` with a free seat. Prefers high group numbers (Module 8's templates use the low ones).
 * clash = false: its sessions must not overlap `taken` (null if there is none, or any free group when allowClashes).
 * clash = true:  its sessions MUST overlap `taken`.
 */
function pickGroup(offering, type, taken, { clash = false, allowClashes = false } = {}) {
  const free = offering.groups
    .filter((g) => g.type === type && g.assignedCount < g.maxCapacity)
    .sort((a, b) => b.groupNumber - a.groupNumber);
  const overlaps = (g) => g.sessions.some((s) => taken.some((t) => sessionsOverlap(s, t)));
  if (clash) return free.find(overlaps) ?? null;
  return free.find((g) => !overlaps(g)) ?? (allowClashes ? free[0] ?? null : null);
}

async function seedAdvisingSchedules(ctx) {
  const fail = (msg) => {
    throw new Error(`Module 9 seed (schedules): ${msg}`);
  };
  const term = ctx.currentTerm;
  if (!term) fail('no current term');

  for (const plan of SCHEDULES) {
    const student = await User.findOne({ role: ROLES.STUDENT, fullName: plan.student });
    if (!student) fail(`student "${plan.student}" not found`);
    if (await StudentSchedule.exists({ student: student._id, term: term._id })) fail(`${plan.student} already has a schedule this term`);

    const chosen = []; // groups taken so far (for clash checks)
    const entries = [];
    for (const c of plan.courses) {
      const course = ctx.courseByCode[c.code];
      if (!course) fail(`course "${c.code}" is not in the catalogue`);
      const offering = await CourseOffering.findOne({ course: course._id, term: term._id });
      if (!offering) fail(`no offering of ${c.code} this term`);

      const entry = { offering: offering._id, course: course._id, lectureGroup: null, tutorialGroup: null, labGroup: null, isMandatory: false };
      const types = c.slots ?? SLOT_TYPES.filter((t) => offering.groups.some((g) => g.type === t));
      for (const type of types) {
        const wantClash = c.clash === type;
        const group = pickGroup(offering, type, sessionsOf(chosen), { clash: wantClash, allowClashes: plan.allowClashes });
        if (!group) fail(`${plan.student}: no ${wantClash ? 'clashing' : 'clash-free'} ${type} group with a free seat in ${c.code}`);
        await assignSlot({ offeringId: offering._id, groupId: group._id });
        group.assignedCount += 1; // keep the in-memory copy in step for the next pick
        chosen.push(group);
        entry[`${type}Group`] = group._id;
      }
      entries.push(entry);
    }

    const processed = plan.status === 'processed';
    const schedule = await StudentSchedule.create({
      student: student._id,
      term: term._id,
      kind: 'advising',
      status: plan.status,
      version: 1,
      entries,
      processedAt: processed ? new Date() : null,
    });

    const set = { 'student.workflow.status': plan.workflow.status, 'student.workflow.updatedAt': new Date() };
    if (plan.workflow.blockingStep !== null || processed) set['student.workflow.blockingStep'] = plan.workflow.blockingStep;
    await User.updateOne({ _id: student._id }, { $set: set });

    // Req 123 history: the processing is recorded by the student's advisor, exactly as req 81 will do it.
    if (processed) {
      const advisor = student.student.assignedAdvisor;
      if (!advisor) fail(`${plan.student} has no advisor to record the processing`);
      await logActivity({ student, action: SCHEDULE_ACTIONS.PROCESSED, scheduleVersion: schedule.version, performedBy: advisor });
    }
  }

  await checkAdvisingSchedules(ctx, fail);
}

/** Self-check: each seeded schedule really is what the table above says. */
async function checkAdvisingSchedules(ctx, fail) {
  const term = ctx.currentTerm;
  const load = async (name) => {
    const student = await User.findOne({ role: ROLES.STUDENT, fullName: name }).lean();
    const schedule = await StudentSchedule.findOne({ student: student._id, term: term._id })
      .populate({ path: 'entries.offering', populate: { path: 'course', select: 'code creditHours prerequisites' } })
      .lean();
    if (!schedule) fail(`${name} has no schedule`);
    const groups = schedule.entries.flatMap((e) =>
      SLOT_TYPES.map((t) => e.offering.groups.find((g) => String(g._id) === String(e[`${t}Group`]))).filter(Boolean)
    );
    const missingSlots = schedule.entries.filter((e) =>
      SLOT_TYPES.some((t) => e.offering.groups.some((g) => g.type === t) && !e[`${t}Group`])
    );
    const unpublished = schedule.entries.filter((e) => !e.offering.isPublished);
    let clashes = 0;
    for (let i = 0; i < groups.length; i++)
      for (let j = i + 1; j < groups.length; j++)
        if (groups[i].sessions.some((a) => groups[j].sessions.some((b) => sessionsOverlap(a, b)))) clashes++;
    const hours = schedule.entries.reduce((sum, e) => sum + e.offering.course.creditHours, 0);
    const allowance = getCreditAllowance(student.student.currentSemester, student.student.academicStanding);
    const passed = new Set(await AcademicRecord.distinct('courseCode', { student: student._id, status: 'passed' }));
    const missingPrereqs = schedule.entries.filter((e) => e.offering.course.prerequisites.some((p) => !passed.has(p)));
    return { student, schedule, missingSlots, unpublished, clashes, hours, allowance, missingPrereqs };
  };

  const seif = await load('Seif Abdelrahman');
  if (seif.schedule.status !== 'processed' || seif.schedule.version !== 1 || !seif.schedule.processedAt) fail('Seif should be processed, version 1');
  if (seif.student.student.workflow?.status !== 'Processed') fail('Seif\'s workflow should be "Processed"');
  const seifActivity = await ScheduleActivity.countDocuments({ student: seif.student._id, action: SCHEDULE_ACTIONS.PROCESSED, scheduleVersion: 1 });
  if (seifActivity !== 1) fail(`Seif should have 1 "processed" activity entry, found ${seifActivity}`);

  const problems = (x) => x.missingSlots.length + x.unpublished.length + x.clashes + x.missingPrereqs.length + (x.hours > x.allowance ? 1 : 0);
  if (problems(seif)) fail('Seif\'s schedule should be complete and valid (it is reopened and processed again in the demo)');

  const farida = await load('Farida Mostafa');
  if (farida.schedule.status !== 'draft' || problems(farida)) fail('Farida\'s draft should be complete and valid');

  const mostafa = await load('Mostafa Gamal');
  const expected = {
    'a missing slot': mostafa.missingSlots.length > 0,
    'an unpublished offering': mostafa.unpublished.length > 0,
    'a clash': mostafa.clashes > 0,
    'a missing prerequisite': mostafa.missingPrereqs.length > 0,
    'too many credit hours': mostafa.hours > mostafa.allowance,
  };
  const absent = Object.entries(expected).filter(([, ok]) => !ok).map(([what]) => what);
  if (mostafa.schedule.status !== 'draft' || absent.length) fail(`Mostafa's draft should have ${absent.join(', ') || 'status draft'}`);

  console.log(
    `    Advising schedules: Seif processed (v1, 1 activity) · Farida valid draft (${farida.hours}/${farida.allowance} h) · ` +
      `Mostafa draft with issues (${mostafa.hours}/${mostafa.allowance} h, ${mostafa.clashes} clash(es))`
  );
}

// ---------------------------------------------------------------- unresolved extra hours (req 81)

/**
 * One extra-hours request that is approved but not paid yet, so processing Jana Tamer's ready-for-review schedule
 * (from Module 7's seed) is blocked until it is resolved. Her schedule itself is not touched.
 * It also appears on Module 3's Extra-Hours Records page. Model owners informed (Habiba, Dana).
 */
async function seedExtraHours(ctx) {
  const jana = await User.findOne({ role: ROLES.STUDENT, fullName: 'Jana Tamer' }).lean();
  if (!jana) throw new Error('Module 9 seed (extra hours): student "Jana Tamer" not found');
  await ExtraHoursRequest.create({
    student: jana._id,
    requestDetails: `4 extra credit hours in ${ctx.currentTerm.season} ${ctx.currentTerm.academicYear}`,
    amount: 2400,
    settlementOption: 'wallet',
    reference: 'EH-0013',
    status: 'approved',
  });
  const count = await ExtraHoursRequest.countDocuments({ student: jana._id, status: 'approved', reference: 'EH-0013' });
  if (count !== 1) throw new Error(`Module 9 seed (extra hours): expected 1 approved request for Jana, found ${count}`);
  console.log('    Extra hours: Jana Tamer EH-0013 approved, not paid (blocks processing)');
}

// ---------------------------------------------------------------- mandatory-course removal requests (reqs 65-68)

/**
 * 11 requests: 9 in the current term (Winter 2026/2027) and 2 in the previous term (Spring 2025/2026), so the
 * Coordinator's list can prove it defaults to the current term.
 * Every course is a real mandatory candidate in Module 10's records (never passed, latest attempt failed or
 * unattended), and the advisor is the student's assigned advisor. Mostafa Gamal and Nada Essam have no advisor,
 * so they have no requests. No StudentSchedule is created or changed here.
 *
 * Reason types (sheet: "incorrect mandatory designation due to first- or second-makeup eligibility, or deferral when
 * the student completed more than 157 hours or would otherwise take restricted pairs of CS, Math or Physics courses
 * in the same term"):
 *  - wrong_designation_makeup: Farida and Ali have one failed course, so a second makeup is still open to them.
 *    Seif's (three failed/unattended) and the unattended DE 303 are rejected for that reason.
 *  - deferral_over_157_hours: students with completedHours > 157 (checked below).
 *  - deferral_restricted_pair: the failed course would sit with in-progress CS courses (`pairWith`, checked below).
 */
const CURRENT = 'current';
const PREVIOUS = 'previous'; // Spring 2025/2026

const REMOVAL_REQUESTS = [
  {
    student: 'Ali Ashraf', course: 'CSEN 202', reasonType: 'wrong_designation_makeup', status: 'Rejected', term: CURRENT,
    submitted: [20, '10:15'], reviewed: [19, '13:40'],
    reason: "CSEN 202 is Ali's only failed course, so he is eligible for the second makeup. It should not be marked as a mandatory course this term.",
    note: "The second-makeup eligibility is not confirmed on the student's record yet. Attach the Examinations Office confirmation and resubmit.",
  },
  {
    student: 'Malak Hany', course: 'PHYS 202', reasonType: 'deferral_over_157_hours', status: 'Approved', term: CURRENT,
    submitted: [18, '09:30'], reviewed: [15, '11:00'],
    reason: 'Malak has completed 180 credit hours, more than 157, so PHYS 202 can be deferred to a later term without delaying her graduation.',
    note: 'Approved: more than 157 hours completed. PHYS 202 is deferred.',
  },
  {
    student: 'Seif Abdelrahman', course: 'COMM 401', reasonType: 'wrong_designation_makeup', status: 'Rejected', term: CURRENT,
    submitted: [16, '12:45'], reviewed: [14, '10:10'],
    reason: 'Seif failed COMM 401 in the Spring makeup. He should be allowed a second makeup instead of retaking the whole course.',
    note: 'Seif has three failed or unattended courses (COMM 401, EDPT 201 and DE 303). A second makeup is only available with one or two failed courses, so COMM 401 stays mandatory.',
  },
  {
    student: 'Hamza Wael', course: 'CSEN 702', reasonType: 'deferral_restricted_pair', status: 'Approved', term: CURRENT, pairWith: ['CSEN 901', 'CSEN 903'],
    submitted: [12, '11:20'], reviewed: [10, '14:30'],
    reason: 'Retaking CSEN 702 this term would put it in the same term as CSEN 901 and CSEN 903, a restricted pair of CS courses. Hamza has also completed 204 hours.',
    note: 'Approved: CSEN 702 is deferred to avoid the restricted CS pair with CSEN 901 and CSEN 903.',
  },
  {
    student: 'Rana Magdy', course: 'MNGT 601', reasonType: 'deferral_over_157_hours', status: 'Pending', term: CURRENT,
    submitted: [9, '10:05'],
    reason: 'Rana has completed 207 credit hours. MNGT 601 (unattended in Spring 2024/2025) can be deferred so she can focus on her semester 9 courses.',
  },
  {
    student: 'Jana Tamer', course: 'PHYSt 301', reasonType: 'deferral_over_157_hours', status: 'Pending', term: CURRENT,
    submitted: [6, '13:15'],
    reason: 'Jana has completed 180 credit hours and has already used both makeups for PHYSt 301. We ask to defer it to a later term.',
  },
  {
    student: 'Farida Mostafa', course: 'CSEN 202', reasonType: 'wrong_designation_makeup', status: 'Pending', term: CURRENT,
    submitted: [3, '09:50'],
    reason: "CSEN 202 is Farida's only failed course, so the second makeup is still open to her. It was marked as mandatory by mistake.",
  },
  {
    student: 'Youssef Ibrahim', course: 'PHYSt 301', reasonType: 'deferral_restricted_pair', status: 'Pending', term: CURRENT, pairWith: ['CSEN 701', 'CSEN 702', 'CSEN 703', 'CSEN 704'],
    submitted: [1, '15:25'],
    reason: 'Retaking PHYSt 301 this term would place it with CSEN 701, 702, 703 and 704, a restricted Physics and CS combination. We ask to defer it.',
  },
  {
    student: 'Ali Ashraf', course: 'CSEN 202', reasonType: 'wrong_designation_makeup', status: 'Pending', term: CURRENT,
    submitted: [0, '09:05'],
    reason: "Resubmitted with the Examinations Office confirmation: CSEN 202 is Ali's only failed course, so he is eligible for the second makeup.",
  },
  {
    student: 'Seif Abdelrahman', course: 'DE 303', reasonType: 'wrong_designation_makeup', status: 'Rejected', term: PREVIOUS,
    submitted: '2026-02-15T10:20:00', reviewed: '2026-02-18T12:05:00',
    reason: 'Seif missed DE 303 because of illness. He should sit the makeup instead of retaking the course.',
    note: 'DE 303 was unattended, and unattended courses have no makeup. The course stays mandatory.',
  },
  {
    student: 'Rana Magdy', course: 'DE 404', reasonType: 'deferral_over_157_hours', status: 'Approved', term: PREVIOUS,
    submitted: '2026-02-17T11:40:00', reviewed: '2026-02-19T09:30:00',
    reason: 'Rana has completed more than 157 credit hours. DE 404 (unattended in Spring 2023/2024) can be deferred.',
    note: 'Approved: more than 157 hours completed. DE 404 is deferred.',
  },
];

// What the self-check expects (change these together with the table above).
const EXPECTED = { total: 11, current: 9, Pending: 5, Approved: 3, Rejected: 3, minAdvisors: 3, reasonTypes: 3 };
const OVER_157_HOURS = 157;

/** [daysAgo, 'HH:mm'] -> that local day and time (never in the future); an ISO string -> that date. */
function when(value) {
  if (typeof value === 'string') return new Date(value);
  const [daysAgo, time] = value;
  const [h, m] = time.split(':').map(Number);
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo, h, m);
  return d > now ? new Date(now.getTime() - 60 * 1000) : d;
}

async function seedRemovalRequests(ctx) {
  const fail = (msg) => {
    throw new Error(`Module 9 seed (removal requests): ${msg}`);
  };

  const currentTerm = ctx.currentTerm;
  const previousTerm = ctx.terms.find((t) => !t.isCurrent && t.season === 'Spring' && t.academicYear === '2025/2026');
  if (!currentTerm) fail('no current term');
  if (!previousTerm) fail('the Spring 2025/2026 term is missing from seed/data/terms.js');
  if (!ctx.coordinator) fail('no coordinator account');

  // Fresh copies: Module 10 changes completedHours for Hamza and Rana after the users were created.
  const names = [...new Set(REMOVAL_REQUESTS.map((r) => r.student))];
  const students = await User.find({ role: ROLES.STUDENT, fullName: { $in: names } }).lean();
  const studentByName = new Map(students.map((s) => [s.fullName, s]));

  const docs = [];
  for (const r of REMOVAL_REQUESTS) {
    const label = `${r.student} / ${r.course}`;
    const student = studentByName.get(r.student);
    if (!student) fail(`student "${r.student}" not found`);
    if (!ctx.courseByCode[r.course]) fail(`course "${r.course}" is not in the catalogue`);

    const advisorId = student.student?.assignedAdvisor;
    if (!advisorId) fail(`${r.student} has no assigned advisor`);
    if (!ctx.advisors.some((a) => String(a._id) === String(advisorId))) fail(`${r.student}'s advisor is not a seeded advisor`);

    // Mandatory candidate (same rule as Module 10, req 61): never passed and the latest attempt is failed / unattended.
    // A course with an in-progress row is not a candidate (that row is always the latest).
    const attempts = await AcademicRecord.find({ student: student._id, courseCode: r.course }, 'status').lean();
    const statuses = attempts.map((a) => a.status);
    if (!statuses.some((s) => s === 'failed' || s === 'unattended') || statuses.includes('passed') || statuses.includes('in_progress')) {
      fail(`${label} is not a mandatory candidate in the academic records (${statuses.join(', ') || 'no attempts'})`);
    }

    if (r.reasonType === 'deferral_over_157_hours' && !(student.student.completedHours > OVER_157_HOURS)) {
      fail(`${label}: over-157-hours reason but ${r.student} has ${student.student.completedHours} hours`);
    }
    if (r.reasonType === 'deferral_restricted_pair') {
      const inProgress = await AcademicRecord.distinct('courseCode', {
        student: student._id,
        status: 'in_progress',
        courseCode: { $in: r.pairWith ?? [] },
      });
      if (!r.pairWith?.length || inProgress.length !== r.pairWith.length) {
        fail(`${label}: restricted-pair courses ${r.pairWith?.join(', ')} are not all in progress for ${r.student}`);
      }
    }

    const decided = r.status !== 'Pending';
    if (decided && (!r.reviewed || !r.note)) fail(`${label}: a ${r.status} request needs reviewed and note`);
    docs.push({
      student: student._id,
      advisor: advisorId,
      courseCode: r.course,
      reasonType: r.reasonType,
      reason: r.reason,
      term: r.term === CURRENT ? currentTerm._id : previousTerm._id,
      status: r.status,
      reviewedBy: decided ? ctx.coordinator._id : null,
      reviewedAt: decided ? when(r.reviewed) : null,
      coordinatorNotes: decided ? r.note : '',
      createdAt: when(r.submitted),
    });
  }

  // Oldest first, so Ali's rejected CSEN 202 request exists before his pending resubmission
  // (the model allows only one PENDING request per student and course).
  docs.sort((a, b) => a.createdAt - b.createdAt);
  for (const doc of docs) await MandatoryRemovalRequest.create(doc);

  // Self-check on what is now in the database.
  const count = (filter = {}) => MandatoryRemovalRequest.countDocuments(filter);
  const [total, current, pending, approved, rejected, advisors, reasonTypes] = await Promise.all([
    count(),
    count({ term: currentTerm._id }),
    count({ status: 'Pending' }),
    count({ status: 'Approved' }),
    count({ status: 'Rejected' }),
    MandatoryRemovalRequest.distinct('advisor'),
    MandatoryRemovalRequest.distinct('reasonType'),
  ]);
  const got = { total, current, Pending: pending, Approved: approved, Rejected: rejected };
  for (const [key, value] of Object.entries(got)) {
    if (value !== EXPECTED[key]) fail(`expected ${EXPECTED[key]} ${key} requests, found ${value}`);
  }
  if (advisors.length < EXPECTED.minAdvisors) fail(`expected at least ${EXPECTED.minAdvisors} advisors, found ${advisors.length}`);
  if (reasonTypes.length !== EXPECTED.reasonTypes) fail(`expected ${EXPECTED.reasonTypes} reason types, found ${reasonTypes.length}`);

  console.log(
    `    Removal requests: ${total} (${current} in ${currentTerm.season} ${currentTerm.academicYear}) · ` +
      `${pending} pending, ${approved} approved, ${rejected} rejected · ${advisors.length} advisors`
  );
}
