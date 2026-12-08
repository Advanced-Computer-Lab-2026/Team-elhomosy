import {
  User,
  Term,
  CourseOffering,
  AcademicRecord,
  AdvisorAssignment,
  StudentSchedule,
  SlotChangeRequest,
  ExtraHoursRequest,
  GraduationPlan,
  SchedulingPreference,
} from '../models/index.js';
import { EXTRA_HOUR_PRICES, SETTLEMENT_STATUSES } from '../models/ExtraHoursRequest.js';
import { env } from '../config/env.js';
import { SLOT_TYPES, STUDENT_TYPES } from '../constants/enums.js';
import { studentEmail } from './data/users.js';
import { extraHoursChecks } from './extraHoursChecks.js';
import { makeAllocator, sessionsPerWeek, CAPACITY, ROOMS } from './modules/m07-offerings.js';
import { assignSlot } from '../services/seats.js';
import { sessionsOverlap } from '../services/offeringRules.js';
import { syncSlotChangeWorkflow } from '../services/slotChangeWorkflow.js';
import { validateSchedule, draftBlockingStep, mandatoryCandidates, WORKFLOW, SCHEDULE_STATUS } from '../services/m09-schedule-rules.js';

/**
 * TEST DATA (reqs 27, 62, 79-83, 87, 103-108): everything the testers asked for, added by the LAST seed step
 * (called at the end of Module 6's seed, after every other module), so no other module's data changes. Every part is
 * idempotent (skipped when it already exists) and follows the rules the app enforces:
 *   1. Terms Spring / Summer 2026/2027 and Winter 2027/2028 with published offerings (and a few unpublished drafts, req 27)
 *      for the courses semester 8-10 students still need; plus a few more published offerings this term.
 *   2. Dina Wahdan: clean semester-8 student for GRADUATION PLANS (valid draft this term, no plan yet).
 *   3. Farah Nasser, Zeina Ashour, Hagar Samy: can ask for EXTRA HOURS (valid draft, a course 2 h beyond the allowance).
 *   4. Malek Fawzy: ready schedule + approved UNPAID extra-hours request. Rawan Lotfy: ready schedule + PENDING slot change.
 *   5b. Jomana Reda: semester 8, her graduation plan is SUBMITTED and valid, so the Coordinator has one plan to decide (reqs 107, 110).
 *   5. Laila Hosny: NO schedule at all, so "create the draft" (req 62) can be tested from scratch.
 *   5c. Mayar Sabry: a draft with 5 courses, NO group chosen, and saved preferences: the Auto-arrange demo (Sprint 3).
 *   6. CSEN 605 tutorial 1 is FULL (2 of 2 seats, held by real schedules); tutorials 2 and 3 have free seats.
 *   7. Yara Mohsen already has a failed mandatory course (CSEN 301) with a published offering this term: checked below.
 */

// ---------------------------------------------------------------- 1. terms and offerings

const FUTURE_TERMS = [
  { academicYear: '2026/2027', season: 'Spring', termStart: '2027-02-06', termEnd: '2027-06-30', teachingStart: '2027-02-13', teachingEnd: '2027-05-27', advisingDeadline: '2027-02-27', swapDeadline: '2027-02-20' },
  { academicYear: '2026/2027', season: 'Summer', termStart: '2027-07-03', termEnd: '2027-09-10', teachingStart: '2027-07-10', teachingEnd: '2027-08-28', advisingDeadline: '2027-07-17', swapDeadline: '2027-07-14' },
  { academicYear: '2027/2028', season: 'Winter', termStart: '2027-09-11', termEnd: '2028-01-30', teachingStart: '2027-09-18', teachingEnd: '2027-12-30', advisingDeadline: '2027-12-14', swapDeadline: '2027-12-14' },
];

// One row = one offering. Groups follow the course's hours (a lecture group, two tutorial groups, two lab groups where the course has them).
// Every course used by a seeded graduation plan (Module 2) or still needed by Dina Wahdan has a PUBLISHED offering in the terms it can go to.
const FUTURE_OFFERINGS = {
  'Spring|2026/2027': [
    { code: 'MNGT 601', instructors: ['Dr. Salwa Hegazy'], published: true },
    { code: 'HUMA 1001', instructors: ['Dr. Walid Mounir'], published: true },
    { code: 'SEMR 1001', instructors: ['Dr. Maha Farid'], published: true },
    { code: 'CSEN 1001', instructors: ['Dr. Adel Shawky'], published: true },
    { code: 'CSEN 1002', instructors: ['Dr. Ines Kamal'], published: true },
    { code: 'CSEN 1003', instructors: ['Dr. Fady Aziz'], published: true },
    { code: 'DMET 1001', instructors: ['Dr. Reem Gamal'], published: true },
    { code: 'DMET 1002', instructors: ['Dr. Sameh Nour'], published: true },
    { code: 'DMET 1003', instructors: ['Dr. Heba Ragab'], published: true },
    { code: 'CSEN 603', instructors: ['Dr. Tamer Okasha'], published: false }, // draft: req 27, never shown to students
    { code: 'CSEN 604', instructors: ['Dr. Yara Selim'], published: false }, // draft
  ],
  'Summer|2026/2027': [{ code: 'DE 404', instructors: ['Dr. Katrin Hoffmann'], published: true }],
  'Winter|2027/2028': [
    { code: 'CSEN 901', instructors: ['Dr. Karim Zaki'], published: true },
    { code: 'CSEN 903', instructors: ['Dr. Nadia Fathy'], published: true },
    { code: 'DMET 901', instructors: ['Dr. Sara Wahba'], published: true },
    { code: 'DMET 902', instructors: ['Dr. Hany Rizk'], published: true },
    { code: 'DMET 904', instructors: ['Dr. Dina Lotfy'], published: true },
    { code: 'CSEN 704', instructors: ['Dr. Moustafa Anwar'], published: true },
    { code: 'DMET 502', instructors: ['Dr. Lobna Said'], published: true },
    { code: 'DMET 706', instructors: ['Dr. Bassem Helmy'], published: false }, // draft
  ],
};

// More published offerings THIS term (created after Module 8, so no study-group template changes)
const CURRENT_EXTRA_OFFERINGS = [
  // (this order gives every test student below a clash-free week)
  { code: 'CSEN 605', instructors: ['Dr. Ola Mekky'], published: true, tutorialCaps: [2, 25, 25] }, // tutorial 1 is the FULL group (2 of 2 seats, held by real schedules)
  { code: 'CSEN 502', instructors: ['Dr. Waleed Barakat'], published: true },
  { code: 'CSEN 704', instructors: ['Dr. Moustafa Anwar'], published: true },
  { code: 'CSEN 702', instructors: ['Dr. Hatem Elwan'], published: true }, // Hamza Wael's failed mandatory course: his draft gets it below
  { code: 'DMET 502', instructors: ['Dr. Lobna Said'], published: true },
  { code: 'DMET 501', instructors: ['Dr. Nesma Zaher'], published: true },
  // req 60: the humanities taken with the bachelor project are published THIS term too (HUMA 1001 and SEMR 1001 are offered in Winter and Spring)
  { code: 'HUMA 1001', instructors: ['Dr. Walid Mounir'], published: true },
  { code: 'SEMR 1001', instructors: ['Dr. Maha Farid'], published: true },
];

async function ensureTerm(spec) {
  const found = await Term.findOne({ season: spec.season, academicYear: spec.academicYear });
  if (found) return found;
  const date = (s) => new Date(s);
  return Term.create({
    academicYear: spec.academicYear,
    season: spec.season,
    termStart: date(spec.termStart),
    termEnd: date(spec.termEnd),
    teachingStart: date(spec.teachingStart),
    teachingEnd: date(spec.teachingEnd),
    advisingDeadline: date(spec.advisingDeadline),
    swapDeadline: date(spec.swapDeadline),
    isCurrent: false,
  });
}

/** Adds the offerings of a term that do not exist yet (rooms and times never clash with what the term already has). */
async function ensureOfferings(ctx, term, rows) {
  const existing = await CourseOffering.find({ term: term._id }).lean();
  const used = existing.flatMap((o) => o.groups.flatMap((g) => g.sessions.map((s) => `${s.room}|${s.day}|${s.startTime}`)));
  const alloc = makeAllocator(used);
  let added = 0;
  for (const row of rows) {
    const course = ctx.courseByCode[row.code];
    if (!course) throw new Error(`Test data seed: course "${row.code}" is not in seed/data/courses.js`);
    if (await CourseOffering.exists({ course: course._id, term: term._id })) continue;

    const hours = { lecture: course.lectureHours, tutorial: course.tutorialHours, lab: course.labHours };
    const counts = {
      lecture: hours.lecture > 0 ? 1 : 0,
      tutorial: hours.tutorial > 0 ? (row.tutorialCaps?.length ?? 2) : 0,
      lab: hours.lab > 0 ? 2 : 0,
    };
    const groups = [];
    for (const type of SLOT_TYPES) {
      for (let n = 1; n <= counts[type]; n++) {
        const sessions = [];
        for (let i = 0; i < sessionsPerWeek(hours[type]); i++) {
          if (i > 0) alloc.skipToNextDay();
          sessions.push(alloc.next(type));
        }
        const maxCapacity = type === 'tutorial' && row.tutorialCaps ? row.tutorialCaps[n - 1] : CAPACITY[type];
        groups.push({ type, groupNumber: n, sessions, maxCapacity, assignedCount: 0 });
      }
    }
    await CourseOffering.create({
      course: course._id,
      term: term._id,
      instructors: row.instructors,
      eligibleGroups: course.recommendedFor.map(({ major, semester }) => ({ major, semester })),
      isPublished: row.published,
      groups,
    });
    added += 1;
  }
  return added;
}

// ---------------------------------------------------------------- group choice (clash-free, free seats)

/**
 * Chooses a lecture / tutorial / lab group for every course of `offerings` (lean offerings with their groups): each group
 * has a free seat and no two chosen groups overlap, nor any of `taken` (sessions the student already has). The lowest group
 * numbers are tried first. Returns [{ lecture, tutorial, lab }] (group ids, in the order of `offerings`), or null.
 */
export function planGroups(offerings, taken = []) {
  const slots = [];
  offerings.forEach((o, index) => {
    for (const type of SLOT_TYPES) if (o.groups.some((g) => g.type === type)) slots.push({ index, o, type });
  });
  const picked = [];
  const search = (i, busy) => {
    if (i === slots.length) return true;
    const { o, type } = slots[i];
    const options = o.groups.filter((g) => g.type === type && g.assignedCount < g.maxCapacity).sort((a, b) => a.groupNumber - b.groupNumber);
    for (const g of options) {
      if (g.sessions.some((s) => busy.some((t) => sessionsOverlap(s, t)))) continue;
      picked[i] = g;
      if (search(i + 1, [...busy, ...g.sessions])) return true;
    }
    return false;
  };
  if (!search(0, taken)) return null;
  const plan = offerings.map(() => ({}));
  slots.forEach((slot, i) => {
    plan[slot.index][slot.type] = picked[i]._id;
  });
  return plan;
}

/** Creates the student's advising schedule for the current term with real seats, then derives the workflow like the app does. */
/** leave: { 'DMET 502': ['lab'] } = slots left UNASSIGNED on purpose (the draft then has a missing-slot issue, req 79). */
async function createSchedule(ctx, student, codes, status, leave = {}) {
  const term = ctx.currentTerm;
  const offerings = [];
  for (const code of codes) {
    const course = ctx.courseByCode[code];
    const offering = await CourseOffering.findOne({ course: course._id, term: term._id, isPublished: true }).lean();
    if (!offering) throw new Error(`Test data seed: ${code} has no published offering this term`);
    offerings.push(offering);
  }
  const plan = planGroups(offerings);
  if (!plan) throw new Error(`Test data seed: no clash-free groups with free seats for ${student.fullName} (${codes.join(', ')})`);

  const entries = [];
  for (let i = 0; i < offerings.length; i++) {
    const o = offerings[i];
    const entry = { offering: o._id, course: o.course, lectureGroup: null, tutorialGroup: null, labGroup: null, isMandatory: false };
    for (const type of SLOT_TYPES) {
      if (!plan[i][type]) continue;
      if ((leave[codes[i]] ?? []).includes(type)) continue; // left unassigned on purpose
      await assignSlot({ offeringId: o._id, groupId: plan[i][type] }); // the real seat helper
      entry[`${type}Group`] = plan[i][type];
    }
    entries.push(entry);
  }
  const schedule = await StudentSchedule.create({ student: student._id, term: term._id, kind: 'advising', status, version: 1, entries });
  const { issues } = await validateSchedule(schedule, student);
  if (issues.length && !Object.keys(leave).length) console.warn(`  ! Test data seed: ${student.fullName}'s schedule has issues: ${issues.map((i) => i.message).join('; ')}`);
  const workflow = status === SCHEDULE_STATUS.READY ? WORKFLOW.READY : { status: 'Draft', blockingStep: draftBlockingStep(schedule, issues) };
  await User.updateOne(
    { _id: student._id },
    { $set: { 'student.workflow.status': workflow.status, 'student.workflow.blockingStep': workflow.blockingStep, 'student.workflow.updatedAt': new Date() } },
  );
  return schedule;
}

// ---------------------------------------------------------------- academic records (consistent, in order)

const GRADE_POINTS = { A: 1.0, 'A-': 1.3, 'B+': 1.7, B: 2.0, 'B-': 2.3, 'C+': 2.7, C: 3.0, 'C-': 3.3 }; // GUC scale: 0.7 best, 5.0 worst
const GRADE_CYCLE = ['C+', 'B-', 'C', 'B', 'C+', 'C-', 'B-', 'C'];

/** Winter / Spring terms back from the current Winter 2026/2027: semester k of a student in semester s (s even: one extra Spring gap). */
function termOfSemester(k, s) {
  const j = (s % 2 === 0 ? s + 1 : s) - k; // terms before the current one
  const start = 2026 - Math.ceil(j / 2);
  return { season: j % 2 === 0 ? 'Winter' : 'Spring', academicYear: `${start}/${start + 1}` };
}

/**
 * One PASSED row for every non-elective course of the student's major in the semesters before the current one, except `skip`
 * (courses not taken yet). Each course sits in the term of its semester, so prerequisites always come first. Returns the rows,
 * the GPA they produce (GUC scale) and the passed hours.
 */
export function buildRecords(ctx, { major, currentSemester, skip = [] }) {
  const semesterOf = (c) => Math.min(...(c.recommendedFor ?? []).filter((r) => r.major === major).map((r) => r.semester));
  const list = Object.values(ctx.courseByCode)
    .filter((c) => c.courseType !== 'elective' && (c.recommendedFor ?? []).some((r) => r.major === major))
    .map((c) => ({ c, k: semesterOf(c) }))
    .filter(({ c, k }) => k < currentSemester && !skip.includes(c.code))
    .sort((a, b) => a.k - b.k || a.c.code.localeCompare(b.c.code));

  const semesterByCode = new Map(list.map(({ c, k }) => [c.code, k]));
  const rows = list.map(({ c, k }, i) => {
    for (const p of c.prerequisites ?? []) {
      if (!(semesterByCode.get(p) < k)) throw new Error(`Test data seed: ${c.code} (semester ${k}) needs ${p}, which is not passed in an earlier semester`);
    }
    return { courseCode: c.code, course: c._id, creditHours: c.creditHours, ...termOfSemester(k, currentSemester), status: 'passed', grade: GRADE_CYCLE[i % GRADE_CYCLE.length] };
  });
  const hours = rows.reduce((n, r) => n + r.creditHours, 0);
  const gpa = Math.round((rows.reduce((n, r) => n + GRADE_POINTS[r.grade] * r.creditHours, 0) / hours) * 100) / 100;
  return { rows, gpa, hours };
}

// ---------------------------------------------------------------- students

// Semester-5 and 7 courses an "irregular" semester-8 student has not taken yet (nothing they need depends on them).
const NOT_TAKEN_YET = ['CSEN 502', 'MATH 501', 'CSEN 605', 'CSEN 703', 'CSEN 704', 'DMET 501'];

const STUDENTS = {
  laila: { fullName: 'Laila Hosny', studentId: '58-30101', major: 'CS', currentSemester: 7, studyGroup: '7CS3', advisor: 'Dr. Ahmed Mansour' }, // no schedule at all (req 62)
  dina: { fullName: 'Dina Wahdan', studentId: '55-30102', major: 'CS', currentSemester: 8, studyGroup: '8CS1', advisor: 'Dr. Ahmed Mansour', skip: ['CSEN 704', 'DMET 502'] }, // graduation plans (reqs 103-107)
  farah: { fullName: 'Farah Nasser', studentId: '55-30103', major: 'CS', currentSemester: 8, studyGroup: '8CS1', advisor: 'Dr. Mariam Khaled', skip: NOT_TAKEN_YET }, // extra hours (req 83)
  zeina: { fullName: 'Zeina Ashour', studentId: '55-30104', major: 'CS', currentSemester: 8, studyGroup: '8CS1', advisor: 'Dr. Karim Adel', skip: NOT_TAKEN_YET }, // extra hours (req 83)
  hagar: { fullName: 'Hagar Samy', studentId: '55-30105', major: 'CS', currentSemester: 8, studyGroup: '8CS1', advisor: 'Dr. Heba Youssef', skip: NOT_TAKEN_YET }, // extra hours (req 83)
  malek: { fullName: 'Malek Fawzy', studentId: '55-30106', major: 'CS', currentSemester: 8, studyGroup: '8CS1', advisor: 'Dr. Ahmed Mansour', skip: NOT_TAKEN_YET }, // ready + approved unpaid extra hours (req 81)
  jomana: { fullName: 'Jomana Reda', studentId: '55-30108', major: 'CS', currentSemester: 8, studyGroup: '8CS1', advisor: 'Dr. Ahmed Mansour', inProgress: ['CSEN 1121'] }, // submitted graduation plan (reqs 107, 110)
  hana: { fullName: 'Hana Gaber', studentId: '55-30113', major: 'CS', currentSemester: 8, studyGroup: '8CS1', advisor: 'Dr. Omar Sherif', skip: NOT_TAKEN_YET }, // a valid draft the evaluation seed marks ready (review-phase status demos)
  tasneem: { fullName: 'Tasneem Ayman', studentId: '55-30115', major: 'CS', currentSemester: 8, studyGroup: '8CS1', advisor: 'Dr. Karim Adel', skip: NOT_TAKEN_YET }, // the same, for the fourth status
  lujain: { fullName: 'Lujain Hamed', studentId: '55-30114', major: 'CS', currentSemester: 8, studyGroup: '8CS1', advisor: 'Dr. Mariam Khaled', skip: NOT_TAKEN_YET }, // the same, for another status
  nadine: { fullName: 'Nadine Farouk', studentId: '58-30109', major: 'CS', currentSemester: 7, studyGroup: '7CS3', advisor: 'Dr. Ahmed Mansour' }, // bachelor project in a draft + approved unpaid extra hours for the humanities (req 60)
  mayar: { fullName: 'Mayar Sabry', studentId: '55-30116', major: 'CS', currentSemester: 8, studyGroup: '8CS1', advisor: 'Dr. Ahmed Mansour', skip: NOT_TAKEN_YET }, // Auto-arrange: 5 courses, no groups yet, preferences saved
  rawan: { fullName: 'Rawan Lotfy', studentId: '58-30107', major: 'CS', currentSemester: 7, studyGroup: '7CS3', advisor: 'Dr. Ahmed Mansour' }, // ready + pending slot change (req 81)
};

// Mayar's preferences for Auto-arrange. Her courses have many clash-free weeks, and these wishes tell them apart: Thursday off and
// a free Tuesday afternoon are possible; a week with no 08:15 class is not (CSEN 605 and CSEN 502 only have 08:15 lectures), so even the
// best week misses something and the ranking has a reason to show.
const AUTO_ARRANGE_PREFERENCES = {
  preferredDays: ['Monday', 'Wednesday'],
  avoidedDays: [],
  preferredTimeRanges: [{ day: 'Any', start: '10:00', end: '15:15' }],
  avoidedTimeRanges: [
    { day: 'Any', start: '08:15', end: '09:45' },
    { day: 'Tuesday', start: '15:45', end: '17:15' },
  ],
  preferredGroups: [],
  desiredDaysOff: ['Thursday'],
  note: 'I have a training course on Thursdays.',
  priorityOrder: ['desiredDaysOff', 'avoidedTimeRanges', 'preferredTimeRanges', 'preferredDays'],
};

/** Creates one advising student (user, advisor history, academic record). Returns null when the student id or email already exists. */
async function createStudent(ctx, spec) {
  const email = studentEmail(spec.fullName);
  if (await User.exists({ $or: [{ 'student.studentId': spec.studentId }, { email }] })) return null;
  const advisor = ctx.advisors.find((a) => a.fullName === spec.advisor);
  if (!advisor) throw new Error(`Test data seed: advisor "${spec.advisor}" not found`);

  const { rows, gpa, hours } = buildRecords(ctx, spec);
  if (gpa < 2.5 || gpa > 3.2) throw new Error(`Test data seed: ${spec.fullName}'s GPA ${gpa} is outside 2.5-3.2`);
  const student = await User.create({
    fullName: spec.fullName,
    email,
    role: 'student',
    password: env.SEED_PASSWORD,
    student: {
      studentId: spec.studentId,
      studentType: STUDENT_TYPES.ADVISING,
      major: spec.major,
      currentSemester: spec.currentSemester,
      studyGroup: spec.studyGroup,
      gpa,
      academicStanding: 'good',
      completedHours: hours,
      enrollmentStatus: 'active',
      advisingReasons: [],
      assignedAdvisor: advisor._id,
      walletBalance: 0,
      // a new advising student with no draft yet: the same values the draft builder starts from (Module 6)
      workflow: { status: 'Not Started', blockingStep: 'Advisor must create the draft schedule', pendingRequestTypes: [], updatedAt: new Date() },
    },
  });
  await AdvisorAssignment.create({ student: student._id, advisor: advisor._id, action: 'assigned', performedBy: ctx.coordinator._id });
  // elective courses she is taking now (in progress rows: they fill her first elective slot and never count in the GPA)
  const current = (spec.inProgress ?? []).map((code) => {
    const course = ctx.courseByCode[code];
    return { student: student._id, course: course._id, courseCode: code, creditHours: course.creditHours, academicYear: '2026/2027', season: 'Winter', status: 'in_progress', grade: null };
  });
  await AcademicRecord.insertMany([...rows.map((r) => ({ ...r, student: student._id })), ...current]);
  return student;
}

const daysAgo = (n) => new Date(Date.now() - n * 24 * 60 * 60 * 1000);

/** Hamza Wael failed CSEN 702, and now it has a published offering this term, so it must be in his draft (a mandatory course). */
async function addMandatoryToHamza(ctx) {
  const student = await User.findOne({ fullName: 'Hamza Wael', role: 'student' });
  const course = ctx.courseByCode['CSEN 702'];
  const schedule = student && (await StudentSchedule.findOne({ student: student._id, term: ctx.currentTerm._id, kind: 'advising', status: 'draft' }));
  if (!schedule || schedule.entries.some((e) => String(e.course) === String(course._id))) return;
  const offering = await CourseOffering.findOne({ course: course._id, term: ctx.currentTerm._id, isPublished: true }).lean();
  const taken = [];
  for (const e of schedule.entries) {
    const o = await CourseOffering.findById(e.offering).lean();
    for (const type of SLOT_TYPES) {
      const g = e[`${type}Group`] && o.groups.find((x) => String(x._id) === String(e[`${type}Group`]));
      if (g) taken.push(...g.sessions);
    }
  }
  const plan = planGroups([offering], taken);
  if (!plan) throw new Error("Test data seed: no clash-free groups for Hamza Wael's CSEN 702");
  const entry = { offering: offering._id, course: course._id, lectureGroup: null, tutorialGroup: null, labGroup: null, isMandatory: true };
  for (const type of SLOT_TYPES) {
    if (!plan[0][type]) continue;
    await assignSlot({ offeringId: offering._id, groupId: plan[0][type] });
    entry[`${type}Group`] = plan[0][type];
  }
  schedule.entries.push(entry);
  await schedule.save();
  const { issues } = await validateSchedule(schedule, student);
  if (issues.length) console.warn(`  ! Test data seed: Hamza Wael's draft has issues: ${issues.map((i) => i.message).join('; ')}`);
  await User.updateOne({ _id: student._id }, { $set: { 'student.workflow.blockingStep': draftBlockingStep(schedule, issues), 'student.workflow.updatedAt': new Date() } });
}

/**
 * Adds to the course of the schedule's SECOND entry a lab group whose session is at the same day and time as a session the
 * student already has in the FIRST entry (another room), so the "Assign groups" step has a group that clashes.
 */
async function addClashingLabGroup(ctx, schedule) {
  const [first, second] = schedule.entries;
  const firstOffering = await CourseOffering.findById(first.offering);
  const taken = ['lectureGroup', 'tutorialGroup', 'labGroup'].flatMap((f) => firstOffering.groups.find((g) => String(g._id) === String(first[f]))?.sessions ?? []);
  const offering = await CourseOffering.findById(second.offering);
  if (!taken.length || !offering.groups.some((g) => g.type === 'lab')) throw new Error('Test data seed: no clashing lab group can be added for Dina Wahdan');
  const used = (await CourseOffering.find({ term: ctx.currentTerm._id }).lean()).flatMap((o) => o.groups.flatMap((g) => g.sessions.map((x) => `${x.room}|${x.day}|${x.startTime}`)));
  const at = taken[0];
  const room = ROOMS.lab.find((r) => !used.includes(`${r}|${at.day}|${at.startTime}`));
  if (!room) throw new Error('Test data seed: no free lab room for the clashing group');
  offering.groups.push({
    type: 'lab',
    groupNumber: Math.max(0, ...offering.groups.filter((g) => g.type === 'lab').map((g) => g.groupNumber)) + 1,
    sessions: [{ day: at.day, startTime: at.startTime, endTime: at.endTime, room }],
    maxCapacity: CAPACITY.lab,
    assignedCount: 0,
  });
  await offering.save();
}

export default async function seedTestData(ctx) {
  // ---- 1. terms and offerings (req 27) ----
  let offeringsAdded = 0;
  for (const spec of FUTURE_TERMS) {
    const term = await ensureTerm(spec);
    offeringsAdded += await ensureOfferings(ctx, term, FUTURE_OFFERINGS[`${spec.season}|${spec.academicYear}`] ?? []);
  }
  offeringsAdded += await ensureOfferings(ctx, ctx.currentTerm, CURRENT_EXTRA_OFFERINGS);
  await addMandatoryToHamza(ctx);

  const made = [];
  const mansour = ctx.advisors.find((a) => a.fullName === 'Dr. Ahmed Mansour');
  const coordinator = ctx.coordinator;
  const currentTerm = ctx.currentTerm;

  // ---- 3. extra-hours students: a valid draft 2 h under the allowance (24), and a course that goes 2 h beyond it ----
  // Farah, Zeina and Hagar come first, so Farah and Zeina hold the two seats of CSEN 605 tutorial 1 (the FULL group).
  const EXTRA_DRAFTS = {
    farah: ['CSEN 605', 'CSEN 502', 'MATH 501', 'CSEN 703', 'CSEN 704'], // + DMET 501 (4 h) = 26 h
    zeina: ['CSEN 605', 'CSEN 502', 'MATH 501', 'CSEN 703', 'DMET 501'], // + CSEN 704 (4 h) = 26 h
    hagar: ['CSEN 605', 'CSEN 502', 'MATH 501', 'CSEN 704', 'DMET 501'], // + CSEN 703 (4 h) = 26 h
  };
  for (const [key, codes] of Object.entries(EXTRA_DRAFTS)) {
    const student = await createStudent(ctx, STUDENTS[key]);
    if (!student) continue;
    await createSchedule(ctx, student, codes, SCHEDULE_STATUS.DRAFT);
    made.push(`${student.fullName} ${STUDENTS[key].studentId} (${STUDENTS[key].advisor}): extra hours`);
  }

  // ---- 3a. three more clean, valid 22 h drafts: the evaluation seed marks them ready, with a pending, a deferred and a paid DMET 706 request
  for (const key of ['hana', 'lujain', 'tasneem']) {
    const student = await createStudent(ctx, STUDENTS[key]);
    if (!student) continue;
    await createSchedule(ctx, student, ['CSEN 605', 'CSEN 502', 'MATH 501', 'CSEN 703', 'CSEN 704'], SCHEDULE_STATUS.DRAFT); // 22 of 24 h: DMET 706 (4 h) goes 2 h beyond
    made.push(`${student.fullName} ${STUDENTS[key].studentId} (${STUDENTS[key].advisor}): valid draft (review-phase status demo)`);
  }

  // ---- 3b. two requests waiting for the Coordinator that CAN be approved (reqs 87, 96): each course goes 2 h beyond its student's allowance
  // (Zeina: CSEN 704, Hagar: CSEN 703), so the Coordinator's approval check passes. Farah Nasser stays free for the advisor to ask live (req 83).
  for (const [reference, who, code, daysBack] of [['EH-0048', 'Zeina Ashour', 'CSEN 704', 1], ['EH-0049', 'Hagar Samy', 'CSEN 703', 1]]) {
    const student = await User.findOne({ fullName: who, role: 'student' });
    if (!student || (await ExtraHoursRequest.exists({ reference }))) continue;
    const course = ctx.courseByCode[code];
    const hours = 2;
    await ExtraHoursRequest.create({
      student: student._id,
      advisor: student.student.assignedAdvisor,
      term: ctx.currentTerm._id,
      reference,
      requestDetails: `${hours} extra hours for ${code}`,
      courses: [{ course: course._id, creditHours: hours, kind: 'new', pricePerHour: EXTRA_HOUR_PRICES.new, subtotal: hours * EXTRA_HOUR_PRICES.new }],
      amount: hours * EXTRA_HOUR_PRICES.new,
      checks: extraHoursChecks(student, hours),
      status: 'pending',
      settlementStatus: null,
      createdAt: daysAgo(daysBack),
    });
    made.push(`${who}: pending extra-hours request ${reference} (${code}, ${hours} h)`);
  }

  // ---- 3c. the BACHELOR PROJECT (req 60): an eligible semester-7 student whose DRAFT has the project (Winter), HUMA 1001, SEMR 1001 and a core
  // course (every group chosen); the two humanities (6 h) are covered by an extra-hours request that is APPROVED but not paid yet
  const nadine = await createStudent(ctx, STUDENTS.nadine);
  if (nadine) {
    const humanities = ['HUMA 1001', 'SEMR 1001'].map((code) => ctx.courseByCode[code]);
    const price = EXTRA_HOUR_PRICES.new;
    const lines = humanities.map((c) => ({ course: c._id, creditHours: c.creditHours, kind: 'new', pricePerHour: price, subtotal: c.creditHours * price }));
    const hours = lines.reduce((n, l) => n + l.creditHours, 0); // 6 h
    await ExtraHoursRequest.create({
      student: nadine._id,
      advisor: mansour._id,
      term: currentTerm._id,
      reference: 'EH-0056',
      requestDetails: humanities.map((c) => `${c.creditHours} extra hours for ${c.code}`).join(', '),
      courses: lines,
      amount: hours * price,
      checks: extraHoursChecks(nadine, hours),
      status: 'approved',
      decision: { by: coordinator._id, at: daysAgo(1), note: 'Approved: humanities taken with the bachelor project are extra hours.' },
      settlementStatus: SETTLEMENT_STATUSES.AWAITING_CHOICE, // not paid yet (her wallet is empty): paying it clears the last blocker
      createdAt: daysAgo(2),
    });
    const schedule = await createSchedule(ctx, nadine, ['CSEN 704', 'HUMA 1001', 'SEMR 1001'], SCHEDULE_STATUS.DRAFT);
    schedule.bachelorProject = { season: currentTerm.season, addedBy: mansour._id, addedAt: daysAgo(2) };
    await schedule.save();
    const { issues } = await validateSchedule(schedule, nadine);
    if (issues.length) console.warn(`  ! Test data seed: ${nadine.fullName}'s bachelor draft has issues: ${issues.map((i) => i.message).join('; ')}`);
    await User.updateOne({ _id: nadine._id }, { $set: { 'student.workflow.blockingStep': draftBlockingStep(schedule, issues), 'student.workflow.updatedAt': new Date() } });
    made.push(`${nadine.fullName} ${STUDENTS.nadine.studentId} (${STUDENTS.nadine.advisor}): bachelor project (${currentTerm.season}) + HUMA 1001, SEMR 1001, approved unpaid EH-0056`);
  }

  // ---- 4a. ready schedule + approved, UNPAID extra-hours request (blocks processing, req 81) ----
  const malek = await createStudent(ctx, STUDENTS.malek);
  if (malek) {
    await createSchedule(ctx, malek, ['CSEN 605', 'CSEN 502', 'MATH 501', 'CSEN 703', 'CSEN 704'], SCHEDULE_STATUS.READY); // 22 of 24 h
    const course = ctx.courseByCode['DMET 501'];
    const hours = 2; // DMET 501 (4 h) would go 2 h beyond the allowance
    const price = EXTRA_HOUR_PRICES.new;
    if (!(await ExtraHoursRequest.exists({ reference: 'EH-0030' }))) {
      await ExtraHoursRequest.create({
        student: malek._id,
        advisor: mansour._id,
        term: currentTerm._id,
        reference: 'EH-0030',
        requestDetails: `${hours} extra hours for DMET 501`,
        courses: [{ course: course._id, creditHours: hours, kind: 'new', pricePerHour: price, subtotal: hours * price }],
        amount: hours * price,
        checks: extraHoursChecks(malek, hours),
        status: 'approved',
        decision: { by: coordinator._id, at: daysAgo(1), note: 'Approved: within the 3 hours above the standard allowance.' },
        settlementStatus: SETTLEMENT_STATUSES.AWAITING_CHOICE, // the student has not chosen how to pay yet, so activatedAt stays empty
        createdAt: daysAgo(2),
      });
    }
    made.push(`${malek.fullName} ${STUDENTS.malek.studentId} (${STUDENTS.malek.advisor}): ready + approved unpaid extra hours EH-0030`);
  }

  // ---- 4b. ready schedule + PENDING slot-change request (blocks processing, req 81) ----
  const rawan = await createStudent(ctx, STUDENTS.rawan);
  if (rawan) {
    const schedule = await createSchedule(ctx, rawan, ['CSEN 703', 'CSEN 704', 'DMET 502'], SCHEDULE_STATUS.READY); // 14 of 28 h
    const entry = schedule.entries[0]; // CSEN 703
    await SlotChangeRequest.create({
      student: rawan._id,
      schedule: schedule._id,
      term: currentTerm._id,
      advisor: mansour._id,
      offering: entry.offering,
      course: entry.course,
      slotType: 'tutorial',
      currentGroup: entry.tutorialGroup, // CSEN 703 has five tutorial groups, all with free seats to move to
      note: 'My tutorial starts too early for my commute. Could I move to a later one?',
      status: 'pending',
      createdAt: daysAgo(1),
    });
    await syncSlotChangeWorkflow(rawan._id); // "Change Request Pending", as the API leaves it
    made.push(`${rawan.fullName} ${STUDENTS.rawan.studentId} (${STUDENTS.rawan.advisor}): ready + pending slot change`);
  }

  // ---- 2. clean semester-8 student for graduation plans ----
  const dina = await createStudent(ctx, STUDENTS.dina);
  if (dina) {
    // 10 of 24 h. DMET 502's lab is left UNASSIGNED (req 79: a missing-slot issue, next step "choose the groups") and the course gets a
    // second lab group that CLASHES with her CSEN 704 lab, so Assign groups shows a free group and a clashing one (reqs 76-78)
    const dinaSchedule = await createSchedule(ctx, dina, ['CSEN 704', 'DMET 502'], SCHEDULE_STATUS.DRAFT, { 'DMET 502': ['lab'] });
    await addClashingLabGroup(ctx, dinaSchedule);
    made.push(`${dina.fullName} ${STUDENTS.dina.studentId} (${STUDENTS.dina.advisor}): graduation plan`);
  }

  // ---- 2b. semester-8 student whose graduation plan is SUBMITTED and valid (the Coordinator decides it, reqs 107, 110) ----
  // Her remaining courses: CSEN 901, 903 and DMET 901 (Winter only), HUMA 1001, SEMR 1001 and CSEN 1001-1003 (Spring only), three elective
  // slots (CSEN 1121 fills the first) and the bachelor project. Every course has a published offering in its term; each term is within 24 h.
  const jomana = await createStudent(ctx, STUDENTS.jomana);
  if (jomana && !(await GraduationPlan.exists({ student: jomana._id }))) {
    await GraduationPlan.create({
      student: jomana._id,
      advisor: mansour._id,
      status: 'Submitted',
      submittedAt: daysAgo(1),
      terms: [
        { season: 'Spring', year: '2027/2028', plannedCourses: ['HUMA 1001', 'SEMR 1001', 'CSEN 1001', 'CSEN 1002', 'CSEN 1003', 'ELECTIVE-9-II', 'BACHELOR-PROJECT'] }, // 24 h (one academic year: Winter and Spring 2027/2028)
        { season: 'Winter', year: '2027/2028', plannedCourses: ['CSEN 901', 'CSEN 903', 'DMET 901', 'ELECTIVE-10-I', 'ELECTIVE-10-II'] }, // 20 h
      ],
    });
    made.push(`${jomana.fullName} ${STUDENTS.jomana.studentId} (${STUDENTS.jomana.advisor}): submitted graduation plan`);
  }

  // ---- 5. clean student with NO schedule (req 62) ----
  const laila = await createStudent(ctx, STUDENTS.laila);
  if (laila) made.push(`${laila.fullName} ${STUDENTS.laila.studentId} (${STUDENTS.laila.advisor}): no schedule, create the draft`);

  // ---- 5c. Auto-arrange: a 22 h draft with every group still to choose (no seat is taken) and saved preferences ----
  const mayar = await createStudent(ctx, STUDENTS.mayar);
  if (mayar) {
    const codes = ['CSEN 605', 'CSEN 502', 'MATH 501', 'CSEN 703', 'CSEN 704']; // createSchedule fails loudly if they had no clash-free week
    await createSchedule(ctx, mayar, codes, SCHEDULE_STATUS.DRAFT, Object.fromEntries(codes.map((code) => [code, SLOT_TYPES])));
    await SchedulingPreference.create({ student: mayar._id, term: currentTerm._id, ...AUTO_ARRANGE_PREFERENCES });
    made.push(`${mayar.fullName} ${STUDENTS.mayar.studentId} (${STUDENTS.mayar.advisor}): draft with no groups + preferences (Auto-arrange)`);
  }

  // ---- 7. a failed mandatory course offered this term (Yara Mohsen, req 63) ----
  const yara = await User.findOne({ fullName: 'Yara Mohsen', role: 'student' }).lean();
  if (yara) {
    const candidates = await mandatoryCandidates(yara._id);
    const published = await CourseOffering.find({ term: currentTerm._id, isPublished: true }).populate('course', 'code').lean();
    const offered = new Set(published.map((o) => o.course.code));
    const missing = candidates.filter((c) => offered.has(c.courseCode));
    if (!missing.length) console.warn('  ! Test data seed: Yara Mohsen has no failed mandatory course with a published offering this term');
  }

  console.log(`    Test data: ${offeringsAdded} offerings added (Spring, Summer 2026/2027 and Winter 2027/2028 are new terms)${made.length ? `\n      - ${made.join('\n      - ')}` : ''}`);
}
