import { User, Course, Term, CourseOffering, StudentSchedule, ScheduleTemplate, SwapRequest, Notification, ScheduleActivity, ProbationWarning } from '../../models/index.js';
import { env } from '../../config/env.js';
import { SLOT_TYPES, STUDENT_TYPES } from '../../constants/enums.js';
import { WORKFLOW } from '../../services/m09-schedule-rules.js';
import { sessionsOverlap } from '../../services/offeringRules.js';
import { makeAllocator, sessionsPerWeek, CAPACITY, ROOMS } from './m07-offerings.js';
import { SWAP_STATUSES } from '../../models/SwapRequest.js';
import { logActivity } from '../../utils/activity.js';
import { syncAdvisingWorkflow, REVIEW_PHASE } from '../../services/advisingWorkflow.js';
import { ExtraHoursRequest, FinancialRecord, EXTRA_HOUR_PRICES, SETTLEMENT_STATUSES, SETTLEMENT_OPTIONS, PAYMENT_METHODS, FINANCIAL_STATUSES } from '../../models/index.js';
import { extraHoursChecks } from '../extraHoursChecks.js';
import { getCreditAllowance } from '../../utils/advising.js';
import { ENTRY_STATE, requestState } from '../../services/extraHoursEntries.js';

/**
 * The LAST seed step (evaluation data). It only makes the data of the other seeds consistent and complete; it never
 * deletes anything:
 *   1. a COMPLETED whole-schedule swap between two normal students (reqs 35-38): the two schedules really exchange
 *      their group and every slot, like the API does, and both students become "Swap Completed"
 *   2. a student whose request was WITHDRAWN shows "Swap Withdrawn" (the status the API writes on withdrawing)
 *   3. seat counts: assignedCount = the students really holding the group (drafts, review-ready and processed
 *      schedules). A group that was seeded "full" or "one seat left" keeps being full / almost full: its capacity is
 *      set to the real count (or the real count + 1), the other groups keep their capacity
 *   4. a schedule activity history over the previous 8 months (req 123): processed, reopened with a reason, processed
 *      again; including actions of the removed advisor (req 12)
 *   5. every account has read and unread notifications (req 5)
 * Idempotent: each part first looks whether it is already there.
 */

const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (n) => new Date(Date.now() - n * DAY);
const id = (v) => String(v?._id ?? v);

const REOPEN_REASONS = [
  'The student asked for a different tutorial group after the schedule was processed.',
  'A room change made one lecture clash with the lab, so the slot was corrected.',
  'Approved extra hours were added to the schedule after the payment.',
  'A grade correction made a new course eligible.',
  'The wrong lab group was assigned; it was moved to the student\'s own group.',
];

/* ------------------------------------------------------------------ 0. the previous term, and the empty future Spring (req 24) */

const PREVIOUS_COURSES = [
  { code: 'MATH 203', instructors: ['Dr. Rasha Hosny'] },
  { code: 'PHYS 202', instructors: ['Dr. Hatem Elwan'] },
  { code: 'CSEN 202', instructors: ['Dr. Waleed Barakat'] },
  { code: 'ENGD 301', instructors: ['Dr. Nesma Zaher'] },
  { code: 'ELCT 201', instructors: ['Dr. Lobna Said'] },
];
// The one room / time / instructor that the target term already uses: copying MATH 203 into it flags a conflict (req 24)
const CLASH = { day: 'Saturday', startTime: '08:15', endTime: '09:45', room: 'H1', instructor: 'Dr. Rasha Hosny' };

async function addOfferings(courseByCode, term, rows, { published, fixed = {} }) {
  const existing = await CourseOffering.find({ term: term._id }).lean();
  const used = [...existing.flatMap((o) => o.groups.flatMap((g) => g.sessions.map((x) => `${x.room}|${x.day}|${x.startTime}`))), `${CLASH.room}|${CLASH.day}|${CLASH.startTime}`];
  const alloc = makeAllocator(used);
  const made = [];
  for (const row of rows) {
    const course = courseByCode[row.code];
    if (!course || (await CourseOffering.exists({ course: course._id, term: term._id }))) continue;
    const hours = { lecture: course.lectureHours, tutorial: course.tutorialHours, lab: course.labHours };
    const counts = { lecture: hours.lecture > 0 ? 1 : 0, tutorial: hours.tutorial > 0 ? 2 : 0, lab: hours.lab > 0 ? 2 : 0 };
    const groups = [];
    for (const type of SLOT_TYPES) {
      for (let n = 1; n <= counts[type]; n += 1) {
        const sessions = [];
        for (let i = 0; i < sessionsPerWeek(hours[type]); i += 1) {
          if (fixed[type] && row.code === 'MATH 203' && n === 1 && i === 0) sessions.push({ day: CLASH.day, startTime: CLASH.startTime, endTime: CLASH.endTime, room: CLASH.room });
          else {
            if (i > 0) alloc.skipToNextDay();
            sessions.push(alloc.next(type));
          }
        }
        groups.push({ type, groupNumber: n, sessions, maxCapacity: CAPACITY[type], assignedCount: 0 });
      }
    }
    made.push(await CourseOffering.create({
      course: course._id, term: term._id, instructors: row.instructors,
      eligibleGroups: course.recommendedFor.map(({ major, semester }) => ({ major, semester })), isPublished: published, groups,
    }));
  }
  return made;
}

async function previousTerm(ctx) {
  const previous = await Term.findOne({ isCurrent: false, season: 'Spring', academicYear: '2025/2026' });
  if (!previous) return 'no previous term';
  if (await CourseOffering.exists({ term: previous._id })) return 'already there';
  // 1. offerings of the previous term (published); MATH 203's lecture 1 uses the room / time / instructor above
  await addOfferings(ctx.courseByCode, previous, PREVIOUS_COURSES, { published: true, fixed: { lecture: true } });
  // 2. an empty future Spring with ONE offering that uses the same room, time and instructor: duplicating the previous Spring into it
  //    copies everything as unpublished drafts, skips CSEN 202 (it already exists) and flags the MATH 203 room / instructor conflict
  let future = await Term.findOne({ season: 'Spring', academicYear: '2027/2028' });
  if (!future) {
    future = await Term.create({
      academicYear: '2027/2028', season: 'Spring', termStart: new Date('2028-02-05'), termEnd: new Date('2028-06-30'), teachingStart: new Date('2028-02-12'),
      teachingEnd: new Date('2028-05-25'), advisingDeadline: new Date('2028-02-26'), swapDeadline: new Date('2028-02-19'), isCurrent: false,
    });
  }
  if (!(await CourseOffering.exists({ term: future._id }))) {
    const csen = ctx.courseByCode['CSEN 202'];
    await CourseOffering.create({
      course: csen._id, term: future._id, instructors: [CLASH.instructor], isPublished: false,
      eligibleGroups: csen.recommendedFor.map(({ major, semester }) => ({ major, semester })),
      groups: [
        { type: 'lecture', groupNumber: 1, sessions: [{ day: CLASH.day, startTime: CLASH.startTime, endTime: CLASH.endTime, room: CLASH.room }], maxCapacity: CAPACITY.lecture, assignedCount: 0 },
        { type: 'tutorial', groupNumber: 1, sessions: [{ day: 'Sunday', startTime: '10:00', endTime: '11:30', room: 'C7.201' }, { day: 'Tuesday', startTime: '10:00', endTime: '11:30', room: 'C7.201' }], maxCapacity: CAPACITY.tutorial, assignedCount: 0 },
        { type: 'lab', groupNumber: 1, sessions: [{ day: 'Monday', startTime: '13:45', endTime: '15:15', room: 'C7.Lab1' }, { day: 'Wednesday', startTime: '13:45', endTime: '15:15', room: 'C7.Lab1' }], maxCapacity: CAPACITY.lab, assignedCount: 0 },
      ],
    });
  }
  return 'Spring 2025/2026 has 5 published offerings; Spring 2027/2028 is empty except CSEN 202 (draft)';
}

/* ------------------------------------------------------------------ 0b. an EXPIRED swap request (previous term, deadline passed) */

async function expiredSwap(ctx) {
  const previous = await Term.findOne({ isCurrent: false, season: 'Spring', academicYear: '2025/2026' });
  if (!previous || (await SwapRequest.exists({ term: previous._id, status: SWAP_STATUSES.EXPIRED }))) return 'already there';
  const offerings = await CourseOffering.find({ term: previous._id, isPublished: true }).lean();
  if (offerings.length < 5) return 'no previous-term offerings';
  const codeOf = new Map(Object.values(ctx.courseByCode).map((c) => [id(c), c.code]));
  // two clash-free sets of groups (lowest group numbers first, then highest first): they differ in at least one tutorial or lab
  const choose = (desc) => {
    const slots = offerings.flatMap((o, index) => SLOT_TYPES.filter((type) => o.groups.some((g) => g.type === type)).map((type) => ({ o, index, type })));
    const picked = [];
    const search = (i, busy) => {
      if (i === slots.length) return true;
      const { o, type } = slots[i];
      const options = o.groups.filter((g) => g.type === type).sort((x, y) => (desc ? y.groupNumber - x.groupNumber : x.groupNumber - y.groupNumber));
      for (const g of options) {
        if (g.sessions.some((x) => busy.some((y) => sessionsOverlap(x, y)))) continue;
        picked[i] = g;
        if (search(i + 1, [...busy, ...g.sessions])) return true;
      }
      return false;
    };
    if (!search(0, [])) return null;
    const plan = offerings.map(() => ({}));
    slots.forEach((slot, i) => { plan[slot.index][slot.type] = picked[i]._id; });
    return plan;
  };
  const plan1 = choose(false);
  const plan2 = choose(true);
  if (!plan1 || !plan2 || JSON.stringify(plan1) === JSON.stringify(plan2)) return 'no two different clash-free sets of groups in the previous term';
  const entriesOfPlan = (plan) => offerings.map((o, i) => ({ offering: o._id, course: o.course, lectureGroup: plan[i].lecture ?? null, tutorialGroup: plan[i].tutorial ?? null, labGroup: plan[i].lab ?? null }));
  const templates = [];
  for (const [n, plan] of [[1, plan1], [2, plan2]]) {
    templates.push(await ScheduleTemplate.create({ term: previous._id, major: 'CS', semester: 2, groupNumber: n, studyGroup: `2CS${n}`, isPublished: true, entries: entriesOfPlan(plan) }));
  }
  const when = daysAgo(260);
  const student = await User.create({
    fullName: 'Mennatallah Ayman', email: 'mennatallah.ayman@student.guc.edu.eg', role: 'student', password: env.SEED_PASSWORD,
    student: {
      studentId: '64-13900', studentType: STUDENT_TYPES.NORMAL, major: 'CS', currentSemester: 3, gpa: 2.5, academicStanding: 'good', completedHours: 60,
      // she asked to swap 2CS1 for 2CS2 in Spring 2025/2026 and nobody accepted before the swap deadline: Expired. She has no group this term yet.
      workflow: { status: 'Swap Expired', blockingStep: 'Coordinator must assign a schedule group', pendingRequestTypes: [], updatedAt: daysAgo(250) },
    },
  });
  const schedule = await StudentSchedule.create({ student: student._id, term: previous._id, kind: 'standard', template: templates[0]._id, groupNumber: 1, status: 'processed', version: 1, entries: templates[0].entries, processedAt: when });
  const group = (tpl) => ({ template: tpl._id, studyGroup: tpl.studyGroup, groupNumber: tpl.groupNumber });
  await SwapRequest.create({
    student: student._id, term: previous._id, schedule: schedule._id, currentGroup: group(templates[0]), currentEntries: entriesOf(schedule),
    courseCodes: [...new Set(offerings.map((o) => codeOf.get(id(o.course))))].sort(),
    desiredGroups: [group(templates[1])], status: SWAP_STATUSES.EXPIRED, expiredAt: new Date(previous.swapDeadline.getTime() + 24 * 60 * 60 * 1000 - 1), createdAt: daysAgo(262),
  });
  return 'Mennatallah Ayman: Expired request in Spring 2025/2026';
}

/* ------------------------------------------------------------------ 1. a completed swap */

/** Two normal students (no swap request yet) with the same subjects in different published groups, or null. */
async function freePair(term) {
  const courses = new Map((await Course.find().select('code').lean()).map((c) => [id(c), c.code]));
  const codesOf = (s) => [...new Set(s.entries.map((e) => courses.get(id(e.course))))].sort();
  const schedules = await StudentSchedule.find({ term: term._id, kind: 'standard', status: 'processed' });
  const touched = new Set((await SwapRequest.find({ term: term._id }).select('student').lean()).map((r) => id(r.student)));
  const free = schedules.filter((s) => s.template && !touched.has(id(s.student)));
  for (let i = 0; i < free.length; i += 1) {
    for (let j = i + 1; j < free.length; j += 1) {
      const a = free[i];
      const b = free[j];
      if (id(a.template) === id(b.template) || codesOf(a).join() !== codesOf(b).join()) continue;
      const [ta, tb] = await Promise.all([ScheduleTemplate.findById(a.template).lean(), ScheduleTemplate.findById(b.template).lean()]);
      if (!ta?.isPublished || !tb?.isPublished) continue;
      return { a, b, ta, tb, codes: codesOf(a) };
    }
  }
  return null;
}
const entriesOf = (s) => s.entries.map((e) => (e.toObject ? e.toObject() : e));
const groupOf = (t) => ({ template: t._id, studyGroup: t.studyGroup, groupNumber: t.groupNumber });

async function completedSwap() {
  const term = await Term.findOne({ isCurrent: true });
  if (!term || (await SwapRequest.exists({ term: term._id, status: SWAP_STATUSES.COMPLETED }))) return 'already there';
  const pair = await freePair(term);
  if (!pair) return 'no pair of normal students with the same subjects in different groups';
  const { a, b, ta, tb, codes } = pair;
  const when = daysAgo(3);
  const request = (s, from, to, other) => ({
    student: s.student, term: term._id, schedule: s._id, currentGroup: groupOf(from), currentEntries: entriesOf(s),
    courseCodes: codes, desiredGroups: [groupOf(to)], status: SWAP_STATUSES.COMPLETED, completedAt: when, completedBy: other.student,
    createdAt: daysAgo(6),
  });
  await SwapRequest.create([request(a, ta, tb, b), request(b, tb, ta, a)]);
  // the two schedules exchange their group and every slot (the seats need no change: each group loses one student and gains one)
  const ea = entriesOf(a);
  const eb = entriesOf(b);
  await StudentSchedule.updateOne({ _id: a._id }, { $set: { template: tb._id, groupNumber: tb.groupNumber, entries: eb, processedAt: when }, $inc: { version: 1 } });
  await StudentSchedule.updateOne({ _id: b._id }, { $set: { template: ta._id, groupNumber: ta.groupNumber, entries: ea, processedAt: when }, $inc: { version: 1 } });
  const done = { 'student.workflow.status': 'Swap Completed', 'student.workflow.blockingStep': null, 'student.workflow.updatedAt': when };
  await User.updateOne({ _id: a.student }, { $set: { 'student.studyGroup': tb.studyGroup, ...done } });
  await User.updateOne({ _id: b.student }, { $set: { 'student.studyGroup': ta.studyGroup, ...done } });
  return `completed swap: ${ta.studyGroup} <-> ${tb.studyGroup}`;
}

/* ------------------------------------------------------------------ 2. withdrawn requests show "Swap Withdrawn" */
async function withdrawnStatus() {
  // a withdrawn request that asked for a group with other subjects is not a case a student could have made: drop it
  const courses = new Map((await Course.find().select('code').lean()).map((c) => [id(c), c.code]));
  const codesOfTemplate = async (tid) => {
    const tpl = await ScheduleTemplate.findById(tid).lean();
    return [...new Set((tpl?.entries ?? []).map((e) => courses.get(id(e.course))))].sort().join();
  };
  for (const r of await SwapRequest.find({ status: SWAP_STATUSES.WITHDRAWN }).lean()) {
    const wanted = r.desiredGroups?.[0]?.template;
    if (wanted && (await codesOfTemplate(wanted)) !== [...(r.courseCodes ?? [])].sort().join()) {
      await SwapRequest.deleteOne({ _id: r._id });
      await User.updateOne({ _id: r.student, 'student.workflow.status': 'Swap Withdrawn' }, { $set: { 'student.workflow.status': 'Schedule Assigned', 'student.workflow.blockingStep': null } });
    }
  }
  const withdrawn = await SwapRequest.find({ status: SWAP_STATUSES.WITHDRAWN }).lean();
  let n = 0;
  for (const r of withdrawn) {
    const later = await SwapRequest.exists({ student: r.student, createdAt: { $gt: r.createdAt } });
    const student = await User.findById(r.student).select('student.workflow').lean();
    if (!later && student?.student?.workflow?.status === 'Schedule Assigned') {
      await User.updateOne({ _id: r.student }, { $set: { 'student.workflow.status': 'Swap Withdrawn', 'student.workflow.blockingStep': null, 'student.workflow.updatedAt': r.withdrawnAt ?? new Date() } });
      n += 1;
    }
  }
  if (!(await User.exists({ 'student.workflow.status': 'Swap Withdrawn' }))) {
    const term = await Term.findOne({ isCurrent: true });
    const pair = term && (await freePair(term));
    if (pair) {
      const { a, ta, tb, codes } = pair;
      const when = daysAgo(4);
      await SwapRequest.create({
        student: a.student, term: term._id, schedule: a._id, currentGroup: groupOf(ta), currentEntries: entriesOf(a), courseCodes: codes,
        desiredGroups: [groupOf(tb)], status: SWAP_STATUSES.WITHDRAWN, withdrawnAt: when, createdAt: daysAgo(7),
      });
      await User.updateOne({ _id: a.student }, { $set: { 'student.workflow.status': 'Swap Withdrawn', 'student.workflow.blockingStep': null, 'student.workflow.updatedAt': when } });
      n += 1;
    }
  }
  return `${n} withdrawn`;
}

/* ------------------------------------------------------------------ 3. seat counts */
async function recountSeats() {
  const schedules = await StudentSchedule.find().select('entries').lean();
  const held = new Map();
  for (const s of schedules) for (const e of s.entries) for (const k of ['lectureGroup', 'tutorialGroup', 'labGroup']) if (e[k]) held.set(id(e[k]), (held.get(id(e[k])) ?? 0) + 1);
  let changed = 0;
  let full = 0;
  let almost = 0;
  for (const offering of await CourseOffering.find()) {
    let dirty = false;
    for (const g of offering.groups) {
      const real = held.get(id(g._id)) ?? 0;
      const remaining = g.maxCapacity - g.assignedCount;
      let max = g.maxCapacity;
      if (real >= 1 && remaining <= 0) max = real; // it was full and has students: it stays full
      else if (real >= 1 && remaining === 1) max = real + 1; // one seat left: it stays almost full
      if (g.assignedCount !== real || g.maxCapacity !== max) {
        g.assignedCount = real;
        g.maxCapacity = Math.max(max, real);
        dirty = true;
        changed += 1;
      }
      if (g.maxCapacity - g.assignedCount === 0) full += 1;
      if (g.maxCapacity - g.assignedCount === 1) almost += 1;
    }
    if (dirty) await offering.save();
  }
  return `${changed} groups recounted (${full} full, ${almost} with one seat left)`;
}

/* ------------------------------------------------------------------ 4. activity history */
async function activityHistory() {
  if ((await ScheduleActivity.countDocuments()) >= 30) return 'already there';
  const coordinator = await User.findOne({ role: 'coordinator' }).lean();
  const removed = await User.findOne({ role: 'advisor', fullName: 'Dr. Laila Samir' }).lean(); // removed from the advising system (req 12)
  const students = await User.find({ role: 'student', 'student.studentType': 'advising', isActive: { $ne: false }, 'student.enrollmentStatus': { $ne: 'inactive' } }).sort({ 'student.studentId': 1 }).lean();
  const advisors = new Map((await User.find({ role: 'advisor' }).select('fullName email role').lean()).map((a) => [id(a), a]));
  let n = 0;
  const log = async (student, action, version, staff, ago, reason) => {
    const entry = await logActivity({ student, action, scheduleVersion: version, performedBy: staff, ...(reason ? { reason } : {}) });
    // the raw collection: Mongoose keeps createdAt immutable on updateOne, so the past date would silently stay "now"
    await ScheduleActivity.collection.updateOne({ _id: entry._id }, { $set: { createdAt: daysAgo(ago), updatedAt: daysAgo(ago) } });
    n += 1;
  };
  for (const [i, s] of students.entries()) {
    const own = advisors.get(id(s.student.assignedAdvisor)) ?? coordinator;
    const first = removed && i % 6 === 2 ? removed : own; // some of the oldest actions were done by the removed advisor
    const base = 230 - i * Math.floor(150 / students.length); // spread over the previous 7 months, never into the future (the later steps go up to 42 days back)
    await log(s, 'processed', 1, first, base);
    if (i % 2 === 0) {
      await log(s, 'reopened', 1, i % 4 === 0 ? coordinator : own, base - 12, REOPEN_REASONS[i % REOPEN_REASONS.length]);
      await log(s, 'processed', 2, own, base - 14);
    }
    if (i % 5 === 0) {
      await log(s, 'reopened', 2, coordinator, base - 40, REOPEN_REASONS[(i + 1) % REOPEN_REASONS.length]);
      await log(s, 'processed', 3, own, base - 42);
    }
  }
  return `${n} entries`;
}

/* ------------------------------------------------------------------ 4b. a REOPENED schedule (req 82) */
async function reopenedStudent() {
  const hamza = await User.findOne({ role: 'student', 'student.studentId': '55-30112' }).lean();
  const term = await Term.findOne({ isCurrent: true });
  const schedule = hamza && term && (await StudentSchedule.findOne({ student: hamza._id, term: term._id, kind: 'advising' }));
  if (!schedule) return 'no schedule to reopen';
  if (hamza.student.workflow?.status === 'Reopened') return 'already there';
  const advisor = await User.findById(hamza.student.assignedAdvisor).lean();
  const coordinator = await User.findOne({ role: 'coordinator' }).lean();
  // his history is rewritten as one story: processed, then reopened with a reason; the schedule is a draft again, version 2, hidden from him
  await ScheduleActivity.deleteMany({ student: hamza._id });
  const log = async (action, version, staff, ago, reason) => {
    const entry = await logActivity({ student: hamza, action, scheduleVersion: version, performedBy: staff, ...(reason ? { reason } : {}) });
    // the raw collection: Mongoose keeps createdAt immutable on updateOne, so the past date would silently stay "now"
    await ScheduleActivity.collection.updateOne({ _id: entry._id }, { $set: { createdAt: daysAgo(ago), updatedAt: daysAgo(ago) } });
  };
  await log('processed', 1, advisor ?? coordinator, 40);
  await log('reopened', 1, coordinator, 5, 'A room change put CSEN 702 and his lab on the same slot, so the schedule was reopened to move the lab.');
  await StudentSchedule.updateOne({ _id: schedule._id }, { $set: { status: 'draft', version: 2, processedAt: null } });
  await User.updateOne({ _id: hamza._id }, { $set: { 'student.workflow.status': WORKFLOW.REOPENED.status, 'student.workflow.blockingStep': WORKFLOW.REOPENED.blockingStep, 'student.workflow.updatedAt': daysAgo(5) } });
  await Notification.create({ user: hamza._id, title: 'Your schedule was reopened', message: 'Your advisor reopened your processed schedule to fix a clash. It is hidden until it is marked ready again.', type: 'schedule_reopened', link: '/my-schedule', sender: 'Dr. Salma Farouk (Coordinator)', isRead: false, createdAt: daysAgo(5), updatedAt: daysAgo(5) });
  return 'Hamza Wael: Reopened (v2)';
}

/* ------------------------------------------------------------------ 4c. probation warning emails already sent (req 118) */
async function probationWarnings() {
  const term = await Term.findOne({ isCurrent: true });
  const coordinator = await User.findOne({ role: 'coordinator' }).lean();
  if (!term || (await ProbationWarning.countDocuments({ term: term._id })) > 0) return 'already there';
  const rows = [
    { sid: '58-10231', semesters: 2, sentAgo: 3, count: 1 }, // Youssef Ibrahim: second consecutive semester, warned once (automatically)
    { sid: '55-30112', semesters: 3, sentAgo: 2, count: 2, by: coordinator?._id }, // Hamza Wael: third, warned again by the Coordinator
  ];
  let n = 0;
  for (const r of rows) {
    const u = await User.findOne({ role: 'student', 'student.studentId': r.sid }).lean();
    if (!u) continue;
    await ProbationWarning.create({
      student: u._id, term: term._id, status: 'sent', consecutiveSemesters: r.semesters, gpa: u.student.gpa, emailedTo: u.email,
      sentAt: daysAgo(r.sentAgo), sendCount: r.count, lastSentBy: r.by ?? null, error: null,
    });
    await Notification.create({
      user: u._id, title: 'Probation warning', type: 'probation_warning', sender: 'GUC Scheduling (automatic)', isRead: false, createdAt: daysAgo(r.sentAgo), updatedAt: daysAgo(r.sentAgo),
      message: `You have been on probation for ${r.semesters} consecutive semesters. If you do not leave probation next semester, you may be exposed to termination from the university.`,
    });
    n += 1;
  }
  return `${n} warnings`;
}

/* ------------------------------------------------------------------ 5. notifications for every account */
async function notifications() {
  const have = new Set((await Notification.distinct('user')).map(String));
  const SYSTEM = 'GUC Scheduling (automatic)';
  let n = 0;
  for (const u of await User.find({ isActive: { $ne: false } }).lean()) {
    if (have.has(id(u))) continue;
    const advising = u.student?.studentType === 'advising';
    const normal = u.student?.studentType === 'normal';
    const rows = [
      { title: 'Welcome to GUC Scheduling', message: 'Your account is ready. Your profile and notifications are under the bell.', isRead: true, ago: 20 },
      advising
        ? { title: 'Advising season has started', message: 'Your advisor prepares your schedule. Submit your scheduling preferences before the advising deadline.', isRead: false, ago: 6 }
        : normal
          ? { title: 'Schedule swaps are open', message: 'You can ask to swap your whole schedule for another group until the swap deadline.', isRead: false, ago: 6 }
          : { title: 'Advising season has started', message: 'The advising schedules of this term are open until the advising deadline.', isRead: false, ago: 6 },
    ];
    for (const r of rows) {
      await Notification.create({ user: u._id, title: r.title, message: r.message, type: 'general', sender: SYSTEM, isRead: r.isRead, readAt: r.isRead ? daysAgo(r.ago - 1) : null, createdAt: daysAgo(r.ago), updatedAt: daysAgo(r.ago) });
      n += 1;
    }
  }
  return `${n} notifications`;
}

/* ------------------------------------------------------------------ 6. advising workflow statuses, derived by the app's own rule
 * Four drafts that are ready to be marked ready are marked ready here, each with the requests that lead to one of the four
 * review-phase statuses. The status itself is then DERIVED by syncAdvisingWorkflow (never written by hand). */
const KEEP_AS_DRAFT = new Set(['Rana Magdy', 'Mostafa Gamal', 'Youssef Ibrahim', 'Farida Mostafa']); // named test accounts stay drafts
async function reviewPhaseDemos() {
  const term = await Term.findOne({ isCurrent: true }).lean();
  const course = await Course.findOne({ code: 'DMET 706' }).lean();
  if (!term || !course) return 'no term or course';
  const offering = await CourseOffering.findOne({ term: term._id, course: course._id, isPublished: true }).lean();
  const drafts = await StudentSchedule.find({ term: term._id, kind: 'advising', status: 'draft' }).populate('entries.course', 'creditHours').lean();
  const picked = [];
  const neededOf = new Map(); // student id -> the extra hours DMET 706 needs beyond the allowance (req 63: exactly those)
  for (const sc of drafts) {
    const u = await User.findById(sc.student).lean();
    if (!u || KEEP_AS_DRAFT.has(u.fullName) || u.student.academicStanding === 'probation') continue;
    if (!sc.entries?.length || !/mark the schedule ready/i.test(u.student.workflow?.blockingStep ?? '')) continue;
    if (await ExtraHoursRequest.exists({ student: u._id })) continue;
    // the request follows req 83: DMET 706 goes 1 to 3 hours beyond the allowance, and its groups fit the week clash-free
    const hours = sc.entries.reduce((n, e) => n + (e.course?.creditHours ?? 0), 0);
    const needed = hours + (course.creditHours ?? 0) - getCreditAllowance(u.student.currentSemester, u.student.academicStanding);
    const plan = ['review', 'pending', 'deferred', 'paid'][picked.length];
    if (plan !== 'review' && (needed < 1 || needed > 3 || !offering || !(await pickGroups(sc, offering)))) continue;
    neededOf.set(String(u._id), needed);
    picked.push(u);
    if (picked.length === 4) break;
  }
  const plans = ['review', 'pending', 'deferred', 'paid'];
  const done = [];
  for (const [i, u] of picked.entries()) {
    const plan = plans[i];
    const settled = plan === 'deferred' || plan === 'paid';
    // a request that is NOT settled never puts its course into the schedule (it joins only when the request is paid or deferred, and into a
    // draft: so the course is added here, with clash-free groups, BEFORE the schedule is marked ready)
    const schedule = settled ? await StudentSchedule.findOne({ student: u._id, term: term._id, kind: 'advising' }) : null;
    const groups = settled ? await pickGroups(schedule, offering) : null;
    if (settled && !groups) throw new Error(`Evaluation seed: no clash-free groups with a seat for DMET 706 in ${u.fullName}'s schedule`);
    await StudentSchedule.updateOne({ student: u._id, term: term._id }, { $set: { status: 'ready_for_review' } });
    await User.updateOne({ _id: u._id }, { $set: { 'student.workflow.status': REVIEW_PHASE.REVIEW.status, 'student.workflow.blockingStep': REVIEW_PHASE.REVIEW.blockingStep } });
    if (plan !== 'review') {
      const price = EXTRA_HOUR_PRICES.new;
      const hours = neededOf.get(String(u._id)); // exactly the hours beyond the allowance (the course joins the schedule in linkExtraHoursCourses)
      const number = String(53 + i - 1).padStart(4, '0');
      const when = daysAgo(3);
      const request = await ExtraHoursRequest.create({
        student: u._id, advisor: u.student.assignedAdvisor, term: term._id, reference: `EH-${number}`,
        requestDetails: `${hours} extra ${hours === 1 ? 'hour' : 'hours'} for DMET 706`,
        courses: [{ course: course._id, creditHours: hours, kind: 'new', pricePerHour: price, subtotal: hours * price }],
        amount: hours * price,
        checks: extraHoursChecks(u, hours, { graduatingWithinYear: false }),
        status: plan === 'pending' ? 'pending' : plan === 'paid' ? 'paid' : 'approved',
        settlementStatus: plan === 'pending' ? null : plan === 'paid' ? SETTLEMENT_STATUSES.PAID : SETTLEMENT_STATUSES.DEFERRED,
        ...(plan !== 'pending' && { decision: { by: (await User.findOne({ role: 'coordinator' }))._id, at: when, note: 'Approved.' }, activatedAt: when,
          settlementOption: plan === 'paid' ? SETTLEMENT_OPTIONS.PAY_NOW : SETTLEMENT_OPTIONS.NEXT_INSTALLMENT }),
        createdAt: daysAgo(5),
      });
      if (settled) {
        schedule.entries.push({ offering: offering._id, course: course._id, isMandatory: false, extraHoursRequest: request._id, ...groups });
        schedule.version += 1;
        await schedule.save();
      }
      if (plan === 'deferred') {
        await FinancialRecord.create({ request: request._id, student: u._id, amount: request.amount, settlementOption: SETTLEMENT_OPTIONS.NEXT_INSTALLMENT, status: FINANCIAL_STATUSES.OUTSTANDING,
          reference: `DEF-${number}`, installment: { label: 'Spring 2026/2027 installment' }, confirmedAt: when, history: [{ status: FINANCIAL_STATUSES.OUTSTANDING, at: when, by: u._id }], createdAt: when });
      }
      if (plan === 'paid') {
        await FinancialRecord.create({ request: request._id, student: u._id, amount: request.amount, settlementOption: SETTLEMENT_OPTIONS.PAY_NOW, method: PAYMENT_METHODS.GATEWAY, status: FINANCIAL_STATUSES.PAID,
          reference: `PAY-${number}-1`, gatewayTransactionId: `test_seed_${number}_1`, paidAt: when, history: [{ status: FINANCIAL_STATUSES.PENDING, at: when, by: u._id }, { status: FINANCIAL_STATUSES.PAID, at: when }], createdAt: when });
      }
    }
    done.push(`${u.fullName} (${plan})`);
  }
  return done.join(', ') || 'no draft was ready to mark ready';
}

async function derivedWorkflow() {
  const counts = {};
  for (const u of await User.find({ role: 'student', 'student.studentType': STUDENT_TYPES.ADVISING }).select('_id').lean()) {
    const status = await syncAdvisingWorkflow(u._id);
    if (status) counts[status] = (counts[status] ?? 0) + 1;
  }
  return Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(', ');
}

// ---------------------------------------------------------------- offerings repeat in the same season of the next year (req 103)

const SEASON_ORDER = { Winter: 0, Spring: 1, Summer: 2 };
const TERM_DATES = ['termStart', 'termEnd', 'teachingStart', 'teachingEnd', 'advisingDeadline', 'swapDeadline'];
const nextAcademicYear = (y) => String(y).split('/').map((n) => Number(n) + 1).join('/'); // "2026/2027" -> "2027/2028"

/**
 * Whatever is offered in a term is offered again in the SAME season of the next academic year (Spring 2026/2027 ->
 * Spring 2027/2028, Winter -> Winter, Summer -> Summer), when that term doesn't offer the course yet. A season missing
 * from the coming academic year (Summer 2027/2028) is created first, dates one year after the same season now. Terms are
 * walked oldest first from the CURRENT academic year (past terms stay history), so it carries forward year after year. Every
 * course is copied; a session whose room is already taken at that time moves to a free room of the same kind. The copy has the same instructors, eligible groups and
 * groups (days, times, rooms, maximum capacity), the same published status, and no students (seat counts 0), so a
 * graduation plan (req 103) can place a course in any coming Winter, Spring or Summer it is offered in.
 */
async function mirrorOfferingsToNextYear() {
  let terms = await Term.find().lean();
  const current = terms.find((t) => t.isCurrent);
  // the coming academic year has all three seasons: a missing one (Summer 2027/2028) is made from the same season one
  // year earlier, every date moved one year on, so its offerings have somewhere to go
  const made = [];
  if (current) {
    const comingYear = nextAcademicYear(current.academicYear);
    for (const source of terms.filter((t) => t.academicYear === current.academicYear)) {
      if (terms.some((t) => t.academicYear === comingYear && t.season === source.season)) continue;
      const plusYear = (d) => {
        const x = new Date(d);
        x.setUTCFullYear(x.getUTCFullYear() + 1);
        return x;
      };
      await Term.create({
        academicYear: comingYear,
        season: source.season,
        ...Object.fromEntries(TERM_DATES.map((f) => [f, plusYear(source[f])])),
        isCurrent: false,
      });
      made.push(`${source.season} ${comingYear}`);
    }
    if (made.length) terms = await Term.find().lean();
  }
  const byKey = new Map(terms.map((t) => [`${t.season}|${t.academicYear}`, t]));
  // from the current academic year on (a past term's offerings are history, not carried forward)
  const ordered = [...terms]
    .filter((t) => !current || String(t.academicYear) >= String(current.academicYear))
    .sort((a, b) => String(a.academicYear).localeCompare(String(b.academicYear)) || (SEASON_ORDER[a.season] ?? 9) - (SEASON_ORDER[b.season] ?? 9));
  let copied = 0;
  let moved = 0;
  const pairs = [];
  for (const term of ordered) {
    const target = byKey.get(`${term.season}|${nextAcademicYear(term.academicYear)}`);
    if (!target) continue;
    const [sources, existing] = await Promise.all([
      CourseOffering.find({ term: term._id }).lean(),
      CourseOffering.find({ term: target._id }).select('course groups').lean(),
    ]);
    const have = new Set(existing.map((o) => id(o.course)));
    // the rooms already in use in the target term: every course is copied, but a session whose room is taken at that
    // time moves to another free room of the same kind at the SAME time (no room clash, nothing skipped)
    const busy = existing.flatMap((o) => (o.groups ?? []).flatMap((g) => g.sessions ?? []));
    const taken = (s) => busy.some((b) => b.room === s.room && sessionsOverlap(s, b));
    const docs = sources
      .filter((o) => !have.has(id(o.course)))
      .map((o) => ({
        ...o,
        groups: (o.groups ?? []).map((g) => ({
          ...g,
          sessions: (g.sessions ?? []).map(({ day, startTime, endTime, room }) => {
            let s = { day, startTime, endTime, room };
            if (taken(s)) {
              const free = (ROOMS[g.type] ?? []).find((r) => !taken({ ...s, room: r }));
              if (free) {
                s = { ...s, room: free };
                moved += 1;
              }
            }
            busy.push(s);
            return s;
          }),
        })),
      }))
      .map((o) => ({
        term: target._id,
        course: o.course,
        instructors: [...(o.instructors ?? [])],
        eligibleGroups: (o.eligibleGroups ?? []).map(({ major, semester }) => ({ major, semester })),
        isPublished: Boolean(o.isPublished),
        groups: (o.groups ?? []).map((g) => ({
          type: g.type,
          groupNumber: g.groupNumber,
          maxCapacity: g.maxCapacity,
          assignedCount: 0,
          sessions: (g.sessions ?? []).map(({ day, startTime, endTime, room }) => ({ day, startTime, endTime, room })),
        })),
      }));
    if (docs.length) {
      await CourseOffering.insertMany(docs);
      copied += docs.length;
      pairs.push(`${term.season} ${term.academicYear} -> ${target.academicYear}: ${docs.length}`);
    }
  }
  const termText = made.length ? `${made.join(', ')} created; ` : '';
  return `${termText}${copied ? `${copied} copied (${pairs.join(', ')})${moved ? `, ${moved} session(s) moved to a free room` : ''}` : 'nothing to copy'}`;
}

// ---------------------------------------------------------------- extra-hours courses in the schedules (reqs 83, 87, 91, 92, 102)

/**
 * Lecture / tutorial / lab groups for `offering` that clash with nothing already chosen in `schedule` and still have a
 * seat, as { lectureGroup, tutorialGroup, labGroup } (null when a needed type has no such group). Seats are recounted
 * from the schedules afterwards (recountSeats), so nothing is taken here.
 */
async function pickGroups(schedule, offering) {
  const FIELD = { lecture: 'lectureGroup', tutorial: 'tutorialGroup', lab: 'labGroup' };
  const others = schedule.entries.filter((e) => id(e.offering) !== id(offering._id));
  const offerings = await CourseOffering.find({ _id: { $in: others.map((e) => e.offering) } }).lean();
  const byId = new Map(offerings.map((o) => [id(o._id), o]));
  const taken = [];
  for (const e of others) {
    const o = byId.get(id(e.offering));
    for (const f of Object.values(FIELD)) {
      const g = e[f] && o?.groups.find((x) => id(x._id) === id(e[f]));
      if (g) taken.push(...(g.sessions ?? []));
    }
  }
  const chosen = {};
  for (const type of SLOT_TYPES) {
    const groups = offering.groups.filter((g) => g.type === type);
    if (!groups.length) continue;
    const g = groups.find((x) => x.assignedCount < x.maxCapacity && !(x.sessions ?? []).some((s) => taken.some((t) => sessionsOverlap(s, t))));
    if (!g) return null;
    chosen[FIELD[type]] = g._id;
    taken.push(...(g.sessions ?? []));
  }
  return chosen;
}

/**
 * Keeps the schedules and the extra-hours requests of the current term consistent, by the app's rule: a request's course joins
 * an advising schedule only when the request is SETTLED (paid or deferred: activatedAt set) and only into a DRAFT. A request that is
 * still waiting (pending, approved and not paid) puts nothing into the schedule (so a READY or processed schedule stays complete and
 * within its allowance); a rejected / withdrawn / refunded / cancelled one has no linked course. For a settled course that joins, clash-free
 * groups with a seat are chosen, so the schedule stays valid. Runs before recountSeats, so the seat counts follow.
 */
async function linkExtraHoursCourses() {
  const term = await Term.findOne({ isCurrent: true }).lean();
  if (!term) return 'no current term';
  const requests = await ExtraHoursRequest.find({ $or: [{ term: term._id }, { term: null }] }).populate('student', 'fullName').lean();
  const counts = { linked: 0, added: 0, removed: 0, skipped: 0 };
  const warnings = [];
  for (const r of requests) {
    const state = requestState(r);
    const schedule = await StudentSchedule.findOne({ student: r.student?._id, term: term._id, kind: 'advising' });
    if (!schedule) continue;
    let changed = false;
    if (state === ENTRY_STATE.GONE) {
      const before = schedule.entries.length;
      schedule.entries = schedule.entries.filter((e) => id(e.extraHoursRequest) !== id(r._id));
      if (schedule.entries.length !== before) {
        counts.removed += before - schedule.entries.length;
        changed = true;
      }
    } else if (state === ENTRY_STATE.ACTIVE && schedule.status === 'draft') {
      for (const c of r.courses) {
        const entry = schedule.entries.find((e) => id(e.course) === id(c.course));
        if (entry) {
          if (id(entry.extraHoursRequest) !== id(r._id)) {
            entry.extraHoursRequest = r._id;
            counts.linked += 1;
            changed = true;
          }
          continue;
        }
        const offering = await CourseOffering.findOne({ term: term._id, course: c.course, isPublished: true }).lean();
        if (!offering) {
          counts.skipped += 1;
          warnings.push(`${r.reference}: no published offering for its course`);
          continue;
        }
        const groups = await pickGroups(schedule, offering);
        if (!groups) warnings.push(`${r.reference} (${r.student?.fullName}): no clash-free group with a seat, groups left to assign`);
        schedule.entries.push({ offering: offering._id, course: c.course, isMandatory: false, extraHoursRequest: r._id, ...(groups ?? {}) });
        counts.added += 1;
        changed = true;
      }
    } else {
      counts.skipped += 1; // waiting for the Coordinator or for the payment: its course joins the schedule once it is settled
    }
    if (changed) {
      schedule.version += 1;
      await schedule.save();
    }
  }
  if (warnings.length) console.log(`      extra hours: ${warnings.join(' · ')}`);
  return `${counts.added} added, ${counts.linked} linked, ${counts.removed} removed, ${counts.skipped} waiting`;
}

export default async function seed(ctx) {
  const steps = [
    ['previous term', () => previousTerm(ctx)], ['expired swap', () => expiredSwap(ctx)], ['swap', completedSwap], ['withdrawn', withdrawnStatus],
    // extra hours: the review-phase demos (EH-0053...), then every request linked to its course in the schedule (new
    // rules), BEFORE the seats are recounted from the schedules
    ['review-phase demos', reviewPhaseDemos], ['extra hours', linkExtraHoursCourses],
    // every offering again in the same season of the next academic year (Spring 2026/2027 -> Spring 2027/2028, ...)
    ['next-year offerings', mirrorOfferingsToNextYear],
    ['seats', recountSeats], ['history', activityHistory], ['reopened', reopenedStudent], ['probation', probationWarnings], ['notifications', notifications], ['workflow', derivedWorkflow],
  ];
  const out = [];
  for (const [name, fn] of steps) out.push(`${name}: ${await fn()}`);
  console.log(`    ${out.join(' · ')}`);
}
