import { AcademicRecord, AdvisorAssignment, Course, ExitExamRequest, GraduationPlan, CourseOffering, ExtraHoursRequest, ScheduleTemplate, StudentSchedule, SchedulingPreference, SwapRequest, User } from '../../models/index.js';
import { EXTRA_HOUR_PRICES } from '../../models/ExtraHoursRequest.js';
import { extraHoursChecks, passesChecks } from '../extraHoursChecks.js';
import { STUDENT_TYPES } from '../../constants/enums.js';
import { findSwapChains } from '../../services/swapChains.js';
import { env } from '../../config/env.js';
// Same label and clash rule the API uses, so seeded templates follow exactly the rules of reqs 28 and 29
import { clashes, studyGroupLabel } from '../../controllers/m08-templates.controller.js';

/**
 * Seed data for Schedule Templates & Preferences (Module 8). Only this module's owner edits this file.
 * ctx = { users, advisors, advisingStudents, normalStudents, admin, coordinator, courses, courseByCode, terms, currentTerm }
 *
 * Runs AFTER Module 7, and builds everything from its PUBLISHED offerings in the current term:
 *  - one standard template per major + semester + group (req 28), with clash-free groups: the lecture is
 *    shared, but every template gets its OWN tutorial and lab groups (so Module 7 needs one tutorial/lab group
 *    per study group: e.g. CSEN 701 is taken by 7CS1-3 and 7DMET1-2, so it needs 5 tutorials)
 *  - every normal student assigned to their group's template: a processed StudentSchedule, seats taken with
 *    atomic $inc, workflow status 'Schedule Assigned' (req 30)
 *  - 7CS1 / 7CS2 / 7CS3 share the same course set, so Omar Khalil (7CS1) has swap destinations (req 34);
 *    7DMET groups have a different course set, so they are correctly excluded
 *  - 7DMET1 -> 7DMET2 -> 7DMET3 -> 7DMET1 has a seeded three-student swap chain
 *  - preferences for 3 advising students (reqs 57, 58). Youssef Ibrahim has none on purpose, so the
 *    "no preferences yet" state and a first submission can both be demoed.
 *  - 12 extra normal students in NO study group yet, to demo assigning on the Student groups page (req 30)
 *
 * Demo fixtures are listed in the tables below.
 */

// One row = one template. Its courses are the published offerings eligible for that major + semester.
const TEMPLATES = [
  // ---- Semester 7 ----
  { major: 'CS', semester: 7, groupNumber: 1, published: true },
  { major: 'CS', semester: 7, groupNumber: 2, published: true },
  { major: 'CS', semester: 7, groupNumber: 3, published: true }, // no students: an extra swap destination
  { major: 'DMET', semester: 7, groupNumber: 1, published: true },
  { major: 'DMET', semester: 7, groupNumber: 2, published: true },
  { major: 'DMET', semester: 7, groupNumber: 3, published: true }, // used by the seeded swap chain
  // ---- Semester 5 ----
  { major: 'CS', semester: 5, groupNumber: 1, published: true },
  { major: 'CS', semester: 5, groupNumber: 2, published: true },
  { major: 'CS', semester: 5, groupNumber: 3, published: false }, // DRAFT: students cannot be assigned to it
  { major: 'DMET', semester: 5, groupNumber: 1, published: true },
  // ---- Semester 3 ----
  { major: 'CS', semester: 3, groupNumber: 1, published: true },
  { major: 'DMET', semester: 3, groupNumber: 1, published: true },
];

// Advising students' preferences for the current term, by full name. priorityOrder = most important first.
const PREFERENCES = {
  'Malak Hany': {
    preferredDays: ['Sunday', 'Tuesday'],
    avoidedDays: ['Thursday'],
    preferredTimeRanges: [{ day: 'Any', start: '10:00', end: '15:15' }],
    avoidedTimeRanges: [{ day: 'Any', start: '15:45', end: '17:15' }],
    preferredGroups: [2],
    desiredDaysOff: ['Thursday'],
    note: 'I work part-time on Thursday afternoons.',
    priorityOrder: ['desiredDaysOff', 'avoidedTimeRanges', 'preferredDays', 'preferredTimeRanges', 'preferredGroups', 'avoidedDays'],
  },
  'Seif Abdelrahman': {
    preferredDays: ['Saturday', 'Monday', 'Wednesday'],
    avoidedDays: [],
    preferredTimeRanges: [{ day: 'Any', start: '08:15', end: '13:15' }],
    avoidedTimeRanges: [],
    preferredGroups: [1, 3],
    desiredDaysOff: ['Sunday'],
    note: '',
    priorityOrder: ['preferredTimeRanges', 'preferredGroups', 'desiredDaysOff', 'preferredDays'],
  },
  'Jana Tamer': {
    preferredDays: [],
    avoidedDays: ['Saturday'],
    preferredTimeRanges: [],
    avoidedTimeRanges: [{ day: 'Monday', start: '08:15', end: '11:30' }],
    preferredGroups: [],
    desiredDaysOff: ['Saturday', 'Wednesday'],
    note: 'Transfer student: I still commute from another city on Saturdays.',
    priorityOrder: ['desiredDaysOff', 'avoidedDays', 'avoidedTimeRanges'],
  },
};

// Whole-schedule swap requests (reqs 35-39). Ziad (7CS1) and Salma (7CS2) have a two-way match for reqs 36/37.
// Habiba (7DMET1), Hana (7DMET2), and Nadine (7DMET3) form a three-student loop for the swap-chain demo
// (Karim Fathy is a deactivated account, so he cannot take part).
// Omar Khalil (7CS1) has no request on purpose: he is the account to demo submitting one.
const SWAP_REQUESTS = [
  { student: 'Ziad Hisham', desired: ['7CS2', '7CS3'], status: 'Open', daysAgo: 2 },
  { student: 'Salma Adel', desired: ['7CS1'], status: 'Open', daysAgo: 1 },
  { student: 'Habiba Walid', desired: ['7DMET2'], status: 'Withdrawn', daysAgo: 9, withdrawnDaysAgo: 6 },
  { student: 'Habiba Walid', desired: ['7DMET2'], status: 'Open', daysAgo: 2 },
  { student: 'Hana Mostafa', desired: ['7DMET3'], status: 'Open', daysAgo: 1 },
  { student: 'Nadine Ibrahim', desired: ['7DMET1'], status: 'Open', daysAgo: 1 },
];

const SWAP_CHAIN_STUDENTS = [
  { fullName: 'Nadine Ibrahim', studentId: '58-18947', major: 'DMET', semester: 7, studyGroup: '7DMET3', gpa: 2.2 },
  { fullName: 'Hana Mostafa', studentId: '58-18953', major: 'DMET', semester: 7, studyGroup: '7DMET2', gpa: 2.4 },
];

// Extra-hours requests (reqs 83-87, 96), on top of Module 3's EH-0021..EH-0026 (pending / approved / paid / deferred),
// so the Coordinator's decision filter also has a Rejected and a Withdrawn one. Kinds: repeated EGP 1,000/h, new EGP 800/h.
// Both are requests the API would accept (req 83: not on probation, at most 3 hours above the standard allowance):
// `hours` = the extra hours asked for that course. Their eligibility checks are computed when seeding (req 84).
const EXTRA_HOURS = [
  {
    reference: 'EH-0027', student: 'Rana Magdy', status: 'rejected', daysAgo: 8,
    courses: [{ code: 'DMET 902', kind: 'new', hours: 2 }],
    note: 'Rejected: DMET 902 needs DMET 703 first, which Rana has not passed yet. Choose another course.',
  },
  {
    reference: 'EH-0028', student: 'Seif Abdelrahman', status: 'withdrawn', daysAgo: 5,
    courses: [{ code: 'CSEN 503', kind: 'repeated', hours: 2 }],
  },
];

// Extra normal students who are NOT in any study group yet, to demo assigning (req 30) on the Student groups page.
// Their majors and semesters match the templates above. (The main seed students in seed/data/users.js are all assigned.)
const UNASSIGNED_NORMAL_STUDENTS = [
  // ---- CS semester 7 ----
  { fullName: 'Ahmed Samir', studentId: '58-16021', major: 'CS', semester: 7, gpa: 1.9 },
  { fullName: 'Nour Hesham', studentId: '58-16058', major: 'CS', semester: 7, gpa: 2.2 },
  { fullName: 'Youssef Magdy', studentId: '58-16113', major: 'CS', semester: 7, gpa: 1.4 },
  { fullName: 'Laila Hassan', studentId: '58-16147', major: 'CS', semester: 7, gpa: 2.7 },
  // ---- DMET semester 7 ----
  { fullName: 'Mariam Adel', studentId: '58-16230', major: 'DMET', semester: 7, gpa: 2.0 },
  { fullName: 'Omar Fawzy', studentId: '58-16276', major: 'DMET', semester: 7, gpa: 2.5 },
  // ---- CS semester 5 ----
  { fullName: 'Hassan Tarek', studentId: '61-26034', major: 'CS', semester: 5, gpa: 1.6 },
  { fullName: 'Rawan Khaled', studentId: '61-26071', major: 'CS', semester: 5, gpa: 2.3 },
  { fullName: 'Karim Ehab', studentId: '61-26119', major: 'CS', semester: 5, gpa: 2.9 },
  // ---- DMET semester 5 ----
  { fullName: 'Salma Ashraf', studentId: '61-26182', major: 'DMET', semester: 5, gpa: 1.8 },
  // ---- semester 3 ----
  { fullName: 'Mohamed Nabil', studentId: '64-14025', major: 'CS', semester: 3, gpa: 2.1 },
  { fullName: 'Farah Sherif', studentId: '64-14068', major: 'DMET', semester: 3, gpa: 1.7 },
];

// ---------------------------------------------------------------- helpers (you don't need to edit these)

/** "Ahmed Samir" -> "ahmed.samir@student.guc.edu.eg" (same rule as seed/data/users.js) */
const studentEmail = (fullName) => `${fullName.toLowerCase().replace(/\s+/g, '.')}@student.guc.edu.eg`;

const SLOT_TYPES_IN_ENTRY = [
  ['lecture', 'lectureGroup'],
  ['tutorial', 'tutorialGroup'],
  ['lab', 'labGroup'],
];

/** Groups of one type, starting from the preferred group number and wrapping round, so groups spread out. */
function rotated(groups, prefer) {
  const sorted = [...groups].sort((a, b) => a.groupNumber - b.groupNumber);
  const start = sorted.length ? (prefer - 1) % sorted.length : 0;
  return [...sorted.slice(start), ...sorted.slice(0, start)];
}

/**
 * Picks one lecture, tutorial and lab group per offering (when the offering has that type) so that no two
 * sessions in the template clash and every chosen group still has `seatsNeeded` free seats.
 * Lectures may be shared, but tutorial and lab groups in `ownTaken` (used by another template) are skipped:
 * each study group has its own (same rule as the API).
 * Backtracking: small inputs (2-3 offerings, a few groups each), so it is instant.
 */
export function pickGroups(offerings, prefer, seatsNeeded, ownTaken = new Set()) {
  const picks = []; // [{ offering, type, field, candidates }]
  for (const offering of offerings) {
    for (const [type, field] of SLOT_TYPES_IN_ENTRY) {
      const candidates = rotated(
        offering.groups.filter(
          (g) => g.type === type && g.maxCapacity - g.assignedCount >= seatsNeeded && (type === 'lecture' || !ownTaken.has(String(g._id)))
        ),
        prefer
      );
      const hasType = offering.groups.some((g) => g.type === type);
      if (hasType && candidates.length === 0) return null; // this type is full everywhere
      if (hasType) picks.push({ offering, type, field, candidates });
    }
  }

  const chosen = [];
  const taken = [];
  const search = (i) => {
    if (i === picks.length) return true;
    for (const group of picks[i].candidates) {
      if (group.sessions.some((s) => taken.some((t) => clashes(s, t)))) continue;
      chosen[i] = group;
      taken.push(...group.sessions);
      if (search(i + 1)) return true;
      taken.splice(taken.length - group.sessions.length, group.sessions.length);
    }
    return false;
  };
  if (!search(0)) return null;

  return offerings.map((offering) => {
    const entry = { offering: offering._id, course: offering.course._id, lectureGroup: null, tutorialGroup: null, labGroup: null };
    picks.forEach((p, i) => {
      if (p.offering === offering) entry[p.field] = chosen[i]._id;
    });
    return entry;
  });
}

/** Published offerings in the term that are meant for this major + semester (Module 7's eligibleGroups). */
const offeringsFor = (offerings, major, semester) =>
  offerings
    .filter((o) => o.eligibleGroups.some((e) => e.major === major && e.semester === semester))
    .sort((a, b) => a.course.code.localeCompare(b.course.code));

export default async function seed(ctx) {
  const term = ctx.currentTerm;
  const offerings = await CourseOffering.find({ term: term._id, isPublished: true }).populate('course', 'code');
  if (offerings.length === 0) {
    console.warn('  ! Module 8 seed skipped: Module 7 created no published offerings for the current term');
    return;
  }

  const chainStudents = await User.create(
    SWAP_CHAIN_STUDENTS.map((s) => ({
      fullName: s.fullName,
      email: studentEmail(s.fullName),
      role: 'student',
      password: env.SEED_PASSWORD,
      student: {
        studentId: s.studentId,
        studentType: STUDENT_TYPES.NORMAL,
        major: s.major,
        currentSemester: s.semester,
        studyGroup: s.studyGroup,
        gpa: s.gpa,
        academicStanding: 'good',
        completedHours: (s.semester - 1) * 30,
        workflow: { status: null, blockingStep: 'Coordinator must assign a schedule group', updatedAt: new Date() },
      },
    }))
  );
  ctx.normalStudents.push(...chainStudents);
  ctx.users.push(...chainStudents);

  // Normal students grouped by study group label ("7CS1" -> [students])
  const studentsByGroup = {};
  for (const s of ctx.normalStudents) (studentsByGroup[s.student.studyGroup] ||= []).push(s);

  // ---- Templates (req 28) ----
  // Each template needs its own tutorial/lab groups, so the templates WITH students pick first: if Module 7 has
  // too few groups, an empty template is the one skipped (with a warning), not a group of real students.
  const studentsOf = (row) => (row.published ? (studentsByGroup[studyGroupLabel(row)] || []).length : 0);
  const ordered = [...TEMPLATES].sort((a, b) => studentsOf(b) - studentsOf(a));
  const ownTaken = new Set(); // tutorial/lab group ids already given to a template
  const templateDocs = [];
  for (const row of ordered) {
    const studyGroup = studyGroupLabel(row);
    const ofs = offeringsFor(offerings, row.major, row.semester);
    if (ofs.length === 0) throw new Error(`Module 8 seed: no published offerings for ${row.major} semester ${row.semester}`);

    const seats = studentsOf(row);
    const entries = pickGroups(ofs, row.groupNumber, seats, ownTaken);
    if (!entries) {
      console.warn(`  ! Module 8 seed: skipped template ${studyGroup}: Module 7's offerings have no free clash-free tutorial/lab groups left for it`);
      continue;
    }

    // Remember what this template took: its own tutorial/lab groups, and the seats (in memory) for later templates
    for (const entry of entries) {
      const offering = ofs.find((o) => o._id.equals(entry.offering));
      for (const [type, field] of SLOT_TYPES_IN_ENTRY) {
        if (!entry[field]) continue;
        offering.groups.id(entry[field]).assignedCount += seats;
        if (type !== 'lecture') ownTaken.add(String(entry[field]));
      }
    }

    templateDocs.push({ term: term._id, major: row.major, semester: row.semester, groupNumber: row.groupNumber, studyGroup, isPublished: row.published, entries });
  }
  const templates = await ScheduleTemplate.insertMany(templateDocs);

  // ---- Assign normal students to their group's published template (req 30) ----
  const templateByLabel = Object.fromEntries(templates.filter((t) => t.isPublished).map((t) => [t.studyGroup, t]));
  const now = new Date();
  const schedules = [];
  const assignedIds = [];

  for (const [label, students] of Object.entries(studentsByGroup)) {
    const template = templateByLabel[label];
    if (!template) {
      console.warn(`  ! Module 8 seed: no published template ${label}, ${students.length} normal student(s) left unassigned`);
      continue;
    }

    // Take the seats atomically, one update per chosen group (never read-modify-save)
    for (const entry of template.entries) {
      for (const [, field] of SLOT_TYPES_IN_ENTRY) {
        if (!entry[field]) continue;
        await CourseOffering.updateOne(
          { _id: entry.offering, 'groups._id': entry[field] },
          { $inc: { 'groups.$.assignedCount': students.length } }
        );
      }
    }

    for (const s of students) {
      schedules.push({
        student: s._id,
        term: term._id,
        kind: 'standard',
        template: template._id,
        groupNumber: template.groupNumber,
        status: 'processed',
        entries: template.entries.map((e) => ({ ...e.toObject(), isMandatory: false })),
        processedAt: now,
      });
      assignedIds.push(s._id);
    }
  }

  await StudentSchedule.insertMany(schedules);
  await User.updateMany(
    { _id: { $in: assignedIds }, 'student.studentType': STUDENT_TYPES.NORMAL },
    {
      $set: {
        'student.workflow.status': 'Schedule Assigned',
        'student.workflow.blockingStep': null,
        'student.workflow.updatedAt': now,
      },
    }
  );

  // ---- Scheduling preferences (reqs 57, 58) ----
  const advisingByName = Object.fromEntries(ctx.advisingStudents.map((s) => [s.fullName, s]));
  const preferenceDocs = Object.entries(PREFERENCES).map(([name, prefs]) => {
    const student = advisingByName[name];
    if (!student) throw new Error(`Module 8 seed: advising student "${name}" is not in seed/data/users.js`);
    return { student: student._id, term: term._id, ...prefs };
  });
  await SchedulingPreference.insertMany(preferenceDocs);

  // ---- Swap requests (reqs 35-39): built from each student's processed schedule, like the API does ----
  const DAY = 24 * 60 * 60 * 1000;
  const byName = Object.fromEntries(ctx.normalStudents.map((s) => [s.fullName, s]));
  const swapDocs = [];
  const openIds = [];
  for (const row of SWAP_REQUESTS) {
    const student = byName[row.student];
    const schedule = student && (await StudentSchedule.findOne({ student: student._id, term: term._id }).populate('template'));
    const desired = row.desired.map((label) => templateByLabel[label]).filter(Boolean);
    if (!schedule?.template || desired.length !== row.desired.length) {
      console.warn(`  ! Module 8 seed: skipped a swap request of ${row.student} (no schedule or a desired group is missing)`);
      continue;
    }
    const codes = (await Course.find({ _id: { $in: schedule.entries.map((e) => e.course) } }).select('code').lean()).map((c) => c.code).sort();
    const group = (t) => ({ template: t._id, studyGroup: t.studyGroup, groupNumber: t.groupNumber });
    const at = new Date(Date.now() - row.daysAgo * DAY);
    swapDocs.push({
      student: student._id,
      term: term._id,
      schedule: schedule._id,
      currentGroup: group(schedule.template),
      currentEntries: schedule.entries.map(({ offering, course, lectureGroup, tutorialGroup, labGroup }) => ({ offering, course, lectureGroup, tutorialGroup, labGroup })),
      courseCodes: codes,
      desiredGroups: desired.map(group),
      status: row.status,
      withdrawnAt: row.withdrawnDaysAgo ? new Date(Date.now() - row.withdrawnDaysAgo * DAY) : null,
      createdAt: at,
      updatedAt: row.withdrawnDaysAgo ? new Date(Date.now() - row.withdrawnDaysAgo * DAY) : at,
    });
    if (row.status === 'Open') openIds.push(student._id);
  }
  await SwapRequest.insertMany(swapDocs, { timestamps: false });

  // Swap chains are found from the open requests above. For the demo, Ziad has already accepted the 7CS1 <-> 7CS2 chain
  // (he waits for Salma), and Habiba has accepted the 7DMET loop (she waits for Hana and Nadine).
  const { chains } = await findSwapChains(term._id);
  for (const name of ['Ziad Hisham', 'Habiba Walid']) {
    const chain = chains.find((c) => c.moves.some((m) => m.student.fullName === name));
    if (!chain) continue;
    await SwapRequest.updateOne(
      { _id: chain.moves.find((m) => m.student.fullName === name).requestId },
      { $set: { chainAcceptedKey: chain.key, chainAcceptedAt: new Date() } }
    );
  }
  // ---- Extra-hours requests (reqs 83-87, 96) ----
  const extraDocs = [];
  for (const row of EXTRA_HOURS) {
    const student = advisingByName[row.student];
    const courses = row.courses.map((c) => ({ course: ctx.courseByCode[c.code], kind: c.kind })).filter((c) => c.course);
    if (!student || courses.length !== row.courses.length) {
      console.warn(`  ! Module 8 seed: skipped extra-hours request ${row.reference} (student or course missing)`);
      continue;
    }
    const items = courses.map((c, i) => ({
      course: c.course._id,
      creditHours: row.courses[i].hours ?? c.course.creditHours,
      kind: c.kind,
      pricePerHour: EXTRA_HOUR_PRICES[c.kind],
      subtotal: (row.courses[i].hours ?? c.course.creditHours) * EXTRA_HOUR_PRICES[c.kind], // the hours asked for, not the course's credit hours
    }));
    const at = new Date(Date.now() - row.daysAgo * DAY);
    const later = new Date(at.getTime() + DAY);
    extraDocs.push({
      student: student._id,
      advisor: student.student.assignedAdvisor,
      term: term._id,
      reference: row.reference,
      requestDetails: items.map((c, i) => `${c.creditHours} extra ${c.creditHours === 1 ? 'hour' : 'hours'} for ${row.courses[i].code}`).join(', '),
      courses: items,
      amount: items.reduce((sum, c) => sum + c.subtotal, 0),
      status: row.status,
      checks: extraHoursChecks(student, items.reduce((sum, c) => sum + c.creditHours, 0)), // req 84, same rules as the API
      ...(row.status === 'rejected' && { decision: { by: ctx.coordinator._id, at: later, note: row.note } }),
      ...(row.status === 'withdrawn' && { withdrawnAt: later }),
      createdAt: at,
      updatedAt: later,
    });
  }
  for (const d of extraDocs) {
    if (!passesChecks(d.checks)) console.warn(`  ! Module 8 seed: ${d.reference} breaks the req 83 limits`);
  }
  await ExtraHoursRequest.deleteMany({ reference: { $in: EXTRA_HOURS.map((r) => r.reference) } });
  await ExtraHoursRequest.insertMany(extraDocs, { timestamps: false });

  // Their workflow status comes from the open request (derived, never typed in)
  await User.updateMany(
    { _id: { $in: openIds } },
    { $set: { 'student.workflow.status': 'Swap Request Open', 'student.workflow.blockingStep': 'Waiting for a student in a desired group to accept the swap' } }
  );

  // ---- Extra normal students with no study group yet (to demo assigning, req 30) ----
  // User.create (not insertMany) so the password-hashing hook runs, like the main seed
  await User.create(
    UNASSIGNED_NORMAL_STUDENTS.map((s) => ({
      fullName: s.fullName,
      email: studentEmail(s.fullName),
      role: 'student',
      password: env.SEED_PASSWORD,
      student: {
        studentId: s.studentId,
        studentType: STUDENT_TYPES.NORMAL,
        major: s.major,
        currentSemester: s.semester,
        studyGroup: null,
        gpa: s.gpa,
        academicStanding: 'good',
        completedHours: (s.semester - 1) * 30,
        // Not 'Schedule Assigned' yet: that status comes only from assigning a group (derived, never typed in)
        workflow: { status: null, blockingStep: 'Coordinator must assign a schedule group', updatedAt: new Date() },
      },
    }))
  );

  await seedExtraHoursDemoStudent(ctx);
  await seedGraduationPlanDemoStudents(ctx);
}

/**
 * Nour Hassan: CS semester 8, good standing (GPA 2.4), an advising student of Dr. Omar Sherif with no schedule yet
 * ("Not Started": her advisor still has to create the draft). The curriculum has no semester-8 course and no published
 * offering is open to her this term, so there is nothing valid to put in a draft: she has no schedule rather than an
 * invalid one. Her extra-hours rule is the standard one (not graduating within a year: at most 3 h above the allowance).
 */
const EXTRA_HOURS_DEMO = { fullName: 'Nour Hassan', studentId: '55-27614', major: 'CS', currentSemester: 8, studyGroup: '8CS1', gpa: 2.4 };

async function seedExtraHoursDemoStudent(ctx) {
  const advisor = ctx.advisors.find((a) => a.fullName === 'Dr. Omar Sherif');
  if (!advisor || (await User.exists({ 'student.studentId': EXTRA_HOURS_DEMO.studentId }))) return;

  const student = await User.create({
    fullName: EXTRA_HOURS_DEMO.fullName,
    email: studentEmail(EXTRA_HOURS_DEMO.fullName),
    role: 'student',
    password: env.SEED_PASSWORD,
    student: {
      studentId: EXTRA_HOURS_DEMO.studentId,
      studentType: STUDENT_TYPES.ADVISING,
      major: EXTRA_HOURS_DEMO.major,
      currentSemester: EXTRA_HOURS_DEMO.currentSemester,
      studyGroup: EXTRA_HOURS_DEMO.studyGroup,
      gpa: EXTRA_HOURS_DEMO.gpa,
      academicStanding: 'good',
      completedHours: 150,
      enrollmentStatus: 'active',
      advisingReasons: ['unattended_courses'],
      assignedAdvisor: advisor._id,
      walletBalance: 5000,
      workflow: { status: 'Not Started', blockingStep: 'Advisor must create the draft schedule', pendingRequestTypes: [], updatedAt: new Date() },
    },
  });
  await AdvisorAssignment.create({ student: student._id, advisor: advisor._id, action: 'assigned', performedBy: ctx.coordinator._id });
}

/**
 * Semester-8 students to test the GRADUATION PLAN builder and EXIT EXAM requests (reqs 103-113). All are advising
 * students with courses 1-7 on record, so what is left is the bachelor project, the semester 9 and 10 courses and the
 * electives. Password = SEED_PASSWORD. Every student has electives in progress so what is left FITS the limit of the plan:
 * the courses left are offered only in Winter or only in Spring and each term holds at most 24 h, so 48 h is the most that can
 * be planned (and 22 h + 22 h is a plan that fits). No seeded plan goes over the limit.
 *
 *   Dr. Omar Sherif's students
 *   Nour Hassan    CS    clean, 44 h left (1 elective in progress): build a plan from scratch, 22 h + 22 h fits
 *   Mariam Fathy   CS    a SUBMITTED plan (valid, 22 h + 22 h): the Coordinator rejects it (P1-44); Omar sees only his own
 *   Dr. Karim Adel's students
 *   Tarek Nabil    CS    exactly ONE failed course left (PHYS 202), 2 electives in progress (45 h left), no request yet: ask
 *                        for the exit exam (P1-39), the second ask is refused, the Coordinator approves it (P1-40)
 *   Youmna Adel    CS    TWO failed courses (ELCT 301, PHYSp 301): the exit exam is refused (P1-39). 3 electives in progress.
 *                        A complete DRAFT plan within the limit (22 h + 22 h): it can be submitted
 *   Adam Samir     DMET  one failed course (DMET 704), 2 electives in progress, with a PENDING exit-exam request: the
 *                        Coordinator rejects it (P1-40). An unfinished DRAFT plan, 8 h placed (P1-36, P1-37)
 *   Salma Fouad    DMET  a SUBMITTED plan (valid, 22 h + 22 h): the Coordinator accepts it (P1-43)
 * Plans are terms of ONE academic year (Winter, Spring, Summer 2027/2028), like the builder makes them.
 */
const PLAN_YEAR = '2027/2028';
const PLAN_DEMO_STUDENTS = [
  {
    fullName: 'Mariam Fathy', studentId: '55-27705', major: 'CS', advisor: 'Dr. Omar Sherif', failed: [], inProgress: ['CSEN 1076'],
    plan: {
      status: 'Submitted',
      winter: ['DMET 901', 'CSEN 901', 'CSEN 903', 'BACHELOR-PROJECT', 'ELECTIVE-9-II', 'ELECTIVE-10-I'],
      spring: ['HUMA 1001', 'SEMR 1001', 'CSEN 1001', 'CSEN 1002', 'CSEN 1003', 'ELECTIVE-10-II'],
    },
  },
  { fullName: 'Tarek Nabil', studentId: '55-27701', major: 'CS', advisor: 'Dr. Karim Adel', failed: ['PHYS 202'], inProgress: ['CSEN 1076', 'CSEN 1082'] },
  {
    fullName: 'Youmna Adel', studentId: '55-27703', major: 'CS', advisor: 'Dr. Karim Adel', failed: ['ELCT 301', 'PHYSp 301'], inProgress: ['CSEN 1095', 'CSEN 1113', 'CSEN 1130'],
    plan: {
      status: 'Draft', // complete and within the limit: ELCT 301 and PHYSp 301 are Winter courses, the semester 10 courses Spring
      winter: ['DMET 901', 'CSEN 901', 'CSEN 903', 'BACHELOR-PROJECT', 'ELCT 301', 'PHYSp 301'], // 12 + 2 + 6 + 2 = 22 h
      spring: ['HUMA 1001', 'SEMR 1001', 'CSEN 1001', 'CSEN 1002', 'CSEN 1003', 'ELECTIVE-10-II'], // 18 + 4 = 22 h
    },
  },
  {
    fullName: 'Adam Samir', studentId: '55-27704', major: 'DMET', advisor: 'Dr. Karim Adel', failed: ['DMET 704'], inProgress: ['DMET 1050', 'DMET 1072'],
    plan: { status: 'Draft', winter: ['DMET 901', 'DMET 902'], spring: [] },
    exam: { courseCode: 'DMET 704', reasonType: 'not_offered', reason: 'DMET 704 is not offered in any of the next three terms.' },
  },
  // a deactivated advising student (login blocked, history kept, req 10)
  { fullName: 'Mazen Khaled', studentId: '55-27706', major: 'CS', advisor: 'Dr. Omar Sherif', failed: [], inactive: true },
  {
    fullName: 'Salma Fouad', studentId: '55-27702', major: 'DMET', advisor: 'Dr. Karim Adel', failed: [], inProgress: ['DMET 1061'],
    plan: {
      status: 'Submitted',
      winter: ['DMET 901', 'DMET 902', 'DMET 904', 'BACHELOR-PROJECT', 'ELECTIVE-9-II', 'ELECTIVE-10-I'],
      spring: ['HUMA 1001', 'SEMR 1001', 'DMET 1001', 'DMET 1002', 'DMET 1003', 'ELECTIVE-10-II'],
    },
  },
];
const PLAN_DEMO_GRADE = 'C+';
const PLAN_DEMO_POINTS = 2.7;

/** Courses 1-7 of the major, each passed with C+ (a failed one: F in its term and F again in the first makeup). */
function planDemoRecords(ctx, student, major, failed = [], inProgress = []) {
  const rows = [];
  let points = 0;
  let gpaHours = 0;
  let passedHours = 0;
  const curriculum = Object.values(ctx.courseByCode).filter(
    (c) => c.courseType !== 'elective' && c.recommendedFor.some((r) => r.major === major && r.semester <= 7)
  );
  for (const c of curriculum) {
    const sem = c.recommendedFor.find((r) => r.major === major).semester;
    const academicYear = `${2022 + Math.floor((sem - 1) / 2)}/${2023 + Math.floor((sem - 1) / 2)}`;
    const season = sem % 2 === 1 ? 'Winter' : 'Spring';
    const base = { student, course: c._id, courseCode: c.code, creditHours: c.creditHours, academicYear };
    gpaHours += c.creditHours;
    if (failed.includes(c.code)) {
      rows.push({ ...base, season, grade: 'F', status: 'failed' }, { ...base, season: 'First Makeup', grade: 'F', status: 'failed' });
      points += 5 * c.creditHours;
    } else {
      rows.push({ ...base, season, grade: PLAN_DEMO_GRADE, status: 'passed' });
      points += PLAN_DEMO_POINTS * c.creditHours;
      passedHours += c.creditHours;
    }
  }
  // courses the student is taking now (Winter 2026/2027): they leave the remaining list, and one elective less is left
  for (const code of inProgress) {
    const c = ctx.courseByCode[code];
    if (c) rows.push({ student, course: c._id, courseCode: c.code, creditHours: c.creditHours, academicYear: '2026/2027', season: 'Winter', grade: null, status: 'in_progress' });
  }
  return { rows, gpa: Math.round((points / gpaHours) * 100) / 100, passedHours };
}

async function seedGraduationPlanDemoStudents(ctx) {
  // Nour Hassan (extra-hours demo): the same clean record, so her builder has terms and courses to work with
  const nour = await User.findOne({ 'student.studentId': EXTRA_HOURS_DEMO.studentId });
  if (nour && !(await AcademicRecord.exists({ student: nour._id }))) {
    const demo = planDemoRecords(ctx, nour._id, EXTRA_HOURS_DEMO.major, [], ['CSEN 1121']); // one elective in progress: 44 h left fit 22 h + 22 h
    await AcademicRecord.insertMany(demo.rows);
    // her GPA and completed hours are what her grades give (they were typed in by hand before and did not match)
    await User.updateOne({ _id: nour._id }, { $set: { 'student.gpa': demo.gpa, 'student.completedHours': demo.passedHours } });
  }

  for (const d of PLAN_DEMO_STUDENTS) {
    const advisor = ctx.advisors.find((a) => a.fullName === d.advisor);
    if (!advisor || (await User.exists({ 'student.studentId': d.studentId }))) continue;
    // the user needs an id before its records, so create it first and fix GPA / hours after
    const user = await User.create({
      fullName: d.fullName,
      email: studentEmail(d.fullName),
      role: 'student',
      password: env.SEED_PASSWORD,
      student: {
        studentId: d.studentId,
        studentType: STUDENT_TYPES.ADVISING,
        major: d.major,
        currentSemester: 8,
        studyGroup: `8${d.major === 'CS' ? 'CS' : 'DMET'}1`,
        gpa: 3,
        academicStanding: 'good',
        completedHours: 0,
        enrollmentStatus: 'active',
        advisingReasons: ['unattended_courses'],
        assignedAdvisor: advisor._id,
        walletBalance: 0,
        // no schedule yet: the advisor still has to create the draft (the status follows the records, req 6)
        workflow: { status: 'Not Started', blockingStep: 'Advisor must create the draft schedule', pendingRequestTypes: [], updatedAt: new Date() },
        ...(d.inactive ? { enrollmentStatus: 'inactive' } : {}),
      },
      ...(d.inactive ? { isActive: false } : {}),
    });
    const { rows, gpa, passedHours } = planDemoRecords(ctx, user._id, d.major, d.failed, d.inProgress);
    await AcademicRecord.insertMany(rows);
    await User.updateOne({ _id: user._id }, { $set: { 'student.gpa': gpa, 'student.completedHours': passedHours } });
    await AdvisorAssignment.create({ student: user._id, advisor: advisor._id, action: 'assigned', performedBy: ctx.coordinator._id });

    if (d.plan) {
      const terms = [
        { season: 'Winter', year: PLAN_YEAR, plannedCourses: d.plan.winter },
        { season: 'Spring', year: PLAN_YEAR, plannedCourses: d.plan.spring },
      ].filter((x) => x.plannedCourses.length > 0);
      await GraduationPlan.create({
        student: user._id,
        advisor: advisor._id,
        status: d.plan.status,
        submittedAt: d.plan.status === 'Submitted' ? new Date() : null,
        terms,
      });
    }
    if (d.exam) await ExitExamRequest.create({ student: user._id, advisor: advisor._id, ...d.exam });
  }
}
