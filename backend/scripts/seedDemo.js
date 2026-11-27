/**
 * npm run seed:demo            (asks you to type the database name)
 * npm run seed:demo -- --yes   (no prompt)
 *
 * ADDS realistic demo data for the evaluation ON TOP of `npm run seed`. It never deletes or resets anything, and it is
 * IDEMPOTENT: everything is found by a natural key first (email, student ID, course + term, group type + number,
 * template label, request reference ...), so running it twice adds nothing the second time.
 *
 * SAFETY: it refuses to run against a MongoDB Atlas (shared) cluster unless you add --allow-shared. Announce it to the
 * team first. NODE_ENV=production is always refused.
 *
 * Rules it follows (the app's own):
 *  - group choices are clash-free (pickGroups from the Module 8 seed, the API's clash rule) and never over capacity;
 *    every template keeps its OWN tutorial / lab groups (req 28)
 *  - seat counts are recounted from the real schedules at the end (assignedCount = students actually in the group)
 *  - workflow status + blocking step are DERIVED from the records it wrote (req 6), with the same wording the actions
 *    use (services/m09-schedule-rules.js WORKFLOW, the draft builder's "steps left", services/slotChangeWorkflow.js)
 *  - extra-hours requests carry the req 83/84 checks (seed/extraHoursChecks.js), prices EGP 1,000 / 800 per hour
 *  - processing / reopening history goes through utils/activity.js (req 123)
 */
import readline from 'node:readline/promises';
import mongoose from 'mongoose';
import { env, isProd } from '../src/config/env.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import {
  User, Course, Term, CourseOffering, ScheduleTemplate, StudentSchedule, AcademicRecord, MandatoryRemovalRequest, AdvisorAssignment,
  ScheduleActivity, Notification,
} from '../src/models/index.js';
import { SlotChangeRequest } from '../src/models/SlotChangeRequest.js';
import { ExtraHoursRequest, EXTRA_HOUR_PRICES, SETTLEMENT_STATUSES } from '../src/models/ExtraHoursRequest.js';
import { FinancialRecord, SETTLEMENT_OPTIONS, PAYMENT_METHODS, FINANCIAL_STATUSES } from '../src/models/FinancialRecord.js';
import { SchedulingPreference } from '../src/models/SchedulingPreference.js';
import { DAYS, GUC_SLOTS, PROBATION_GPA, PENDING_REQUEST_TYPES } from '../src/constants/enums.js';
import { validateSchedule, draftBlockingStep, WORKFLOW } from '../src/services/m09-schedule-rules.js';
import { syncSlotChangeWorkflow } from '../src/services/slotChangeWorkflow.js';
import { sessionsOverlap } from '../src/services/offeringRules.js';
import { logActivity } from '../src/utils/activity.js';
import { getCreditAllowance } from '../src/utils/advising.js';
import { extraHoursChecks } from '../src/seed/extraHoursChecks.js';
import { pickGroups } from '../src/seed/modules/m08-templates.js';
import { studyGroupLabel } from '../src/controllers/m08-templates.controller.js';
import { MANDATORY_OFFERINGS, planGroups } from './demoMandatoryOfferings.js';

const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (n) => new Date(Date.now() - n * DAY);
const email = (fullName) => `${fullName.toLowerCase().replace(/[^a-z\s]/g, '').trim().replace(/\s+/g, '.')}@student.guc.edu.eg`;
const staffEmail = (fullName) => `${fullName.replace(/^Dr\.\s*/, '').toLowerCase().replace(/\s+/g, '.')}@guc.edu.eg`;
const SLOT_FIELDS = [
  ['lecture', 'lectureGroup'],
  ['tutorial', 'tutorialGroup'],
  ['lab', 'labGroup'],
];
const added = {}; // collection -> how many documents this run added
const bump = (name, n = 1) => {
  added[name] = (added[name] ?? 0) + n;
};

/* ============================================================== the data ============================================================== */

// 1. the current term's dates (Winter 2026/2027): deadlines in the future, teaching ends 31 Dec
// (relative to the run, like seed/data/terms.js, so they never pass before the evaluation)
const inDays = (n) => new Date(new Date(Date.now() + n * 24 * 60 * 60 * 1000).toISOString().slice(0, 10));
const TERM_DATES = { advisingDeadline: inDays(14), swapDeadline: inDays(10), teachingEnd: inDays(35) };

// 2. offerings to add (published). CSEN 401, MATH 401 and PHYS* 301 stay NOT offered ("mandatory but not offered").
const NEW_OFFERINGS = [
  { code: 'DMET 502', instructors: ['Dr. Rasha Hosny'] }, // DMET 5 (and CS 7)
  { code: 'DMET 704', instructors: ['Dr. Yasser Sabry'] }, // DMET 7
];
const CAPACITY = { lecture: 300, tutorial: 25, lab: 20 };

// 3. templates (study groups). Published unless `draft`. DMET 9 has none on purpose.
const TEMPLATES = [
  ['CS', 3, 1], ['CS', 3, 2], ['CS', 5, 1], ['CS', 5, 2], ['CS', 5, 3, 'draft'], ['CS', 7, 1], ['CS', 7, 2], ['CS', 7, 3],
  ['DMET', 3, 1], ['DMET', 3, 2], ['DMET', 5, 1], ['DMET', 7, 1], ['DMET', 7, 2], ['DMET', 7, 3],
].map(([major, semester, groupNumber, draft]) => ({ major, semester, groupNumber, published: !draft }));

// 4. normal students: each cohort that has a template is topped up to COHORT_SIZE students (main seed + demo), ~70%
//    of them in a study group (spread over ALL the cohort's groups: the least-filled first), ~30% without one
const FIRST = ['Youssef', 'Mariam', 'Omar', 'Nour', 'Ahmed', 'Hana', 'Mohamed', 'Laila', 'Khaled', 'Salma', 'Mostafa', 'Farah', 'Amr', 'Rana', 'Tarek', 'Malak', 'Hassan', 'Jana', 'Karim', 'Habiba', 'Ali', 'Dina', 'Ziad', 'Yasmin', 'Seif', 'Nadine', 'Adham', 'Reem', 'Marwan', 'Aya', 'Hossam', 'Rawan', 'Sherif', 'Menna', 'Ibrahim', 'Nada'];
const LAST = ['Abdelaziz', 'Elsayed', 'Fathy', 'Gaber', 'Hamdy', 'Ismail', 'Lotfy', 'Mahmoud', 'Nasr', 'Ragab', 'Shaker', 'Soliman', 'Tawfik', 'Zaki', 'Badawy', 'Darwish', 'Emam', 'Farouk'];
const COMBOS = [['CS', 3], ['CS', 5], ['CS', 7], ['DMET', 3], ['DMET', 5], ['DMET', 7]];
const ID_PREFIX = { 3: '64', 5: '61', 7: '58', 9: '55' };
const COHORT_SIZE = { '3CS': 9, '5CS': 9, '7CS': 10, '3DMET': 9, '5DMET': 9, '7DMET': 9 };
const IN_GROUP_SHARE = 0.7;
const MAX_PER_COHORT = 10; // demo IDs: <prefix>-171cc (c = cohort, i = 0..9), names unique across all of them
const DEMO_ID = /-171\d\d$/;
/** The i-th demo student of cohort c (deterministic: same name and ID on every run). */
function demoNormal([major, semester], c, i) {
  const n = c * MAX_PER_COHORT + i;
  const fullName = `${FIRST[n % FIRST.length]} ${LAST[(n * 7 + c) % LAST.length]}`;
  return { fullName, studentId: `${ID_PREFIX[semester]}-${17100 + n}`, major, semester, gpa: Number((1.3 + ((n * 37) % 20) / 10).toFixed(2)) };
}

// 5. advisors (the 5 from the main seed + one new one)
const ADVISORS = ['Dr. Heba Youssef', 'Dr. Ahmed Mansour', 'Dr. Omar Sherif', 'Dr. Mariam Khaled', 'Dr. Karim Adel', 'Dr. Nadia Fawzy'];

// 6. advising students: every status, spread over the advisors. courses = the draft's courses ("!" = a failed
//    course retaken as mandatory). failed = failed / unattended courses in their history (Spring 2025/2026).
const DEMO_ADVISING = [
  // ---- Dr. Ahmed Mansour
  { fullName: 'Yassin Abdelhamid', studentId: '61-18201', major: 'CS', semester: 5, gpa: 2.4, reasons: ['transfer'], advisor: 'Dr. Heba Youssef', plan: 'not_started', prefs: true },
  { fullName: 'Nourhan Ezzat', studentId: '58-18202', major: 'CS', semester: 7, gpa: 3.85, reasons: ['probation'], advisor: 'Dr. Ahmed Mansour', plan: 'draft_complete', failed: [['ELCT 301', 'failed']], courses: ['!ELCT 301', 'CSEN 701', 'CSEN 703', 'DMET 502'], note: 'exactly at the 21 h limit (probation)' },
  { fullName: 'Khaled Ragheb', studentId: '61-18203', major: 'CS', semester: 5, gpa: 2.1, reasons: ['more_than_two_failed'], advisor: 'Dr. Karim Adel', plan: 'change_pending', failed: [['MATH 401', 'failed'], ['CSEN 401', 'failed'], ['ELCT 401', 'unattended']], courses: ['CSEN 501', 'MATH 501'], prefs: true },
  // ---- Dr. Mariam Khaled
  { fullName: 'Hagar Mansour', studentId: '64-18204', major: 'UNDECLARED', semester: 3, gpa: 2.6, reasons: ['undeclared_major'], advisor: 'Dr. Mariam Khaled', plan: 'draft_empty', prefs: true },
  { fullName: 'Bassel Ghoneim', studentId: '61-18205', major: 'DMET', semester: 5, gpa: 2.0, reasons: ['transfer'], advisor: 'Dr. Mariam Khaled', plan: 'ready', courses: ['CSEN 501', 'MATH 501', 'DMET 502'], eh: 'approved' },
  { fullName: 'Sara Kamel', studentId: '58-18206', major: 'CS', semester: 7, gpa: 2.3, reasons: ['unattended_courses'], advisor: 'Dr. Mariam Khaled', plan: 'reopened', failed: [['CSEN 501', 'unattended']], courses: ['CSEN 701', 'CSEN 703'], prefs: true, slot: 'withdrawn' },
  // ---- Dr. Omar Sherif
  { fullName: 'Mazen Hegazy', studentId: '58-18207', major: 'CS', semester: 7, gpa: 3.9, reasons: ['probation', 'more_than_two_failed'], advisor: 'Dr. Omar Sherif', plan: 'draft_missing', failed: [['ELCT 301', 'unattended'], ['CSEN 301', 'failed'], ['MATH 301', 'failed']], courses: ['!ELCT 301', '!CSEN 301', 'CSEN 701', 'CSEN 703'], removal: [['MATH 301', 'Approved'], ['ELCT 301', 'Rejected']], note: 'on probation and over the 21 h limit: extra hours blocked' },
  { fullName: 'Rowan Eid', studentId: '58-18208', major: 'DMET', semester: 7, gpa: 1.9, reasons: ['transfer'], advisor: 'Dr. Omar Sherif', plan: 'processed', courses: ['CSEN 701', 'DMET 703'], prefs: true },
  { fullName: 'Fady Naguib', studentId: '61-18209', major: 'CS', semester: 5, gpa: 2.2, reasons: ['more_than_two_failed'], advisor: 'Dr. Omar Sherif', plan: 'pending_approval', failed: [['CSEN 401', 'failed'], ['MATH 401', 'failed'], ['CSEN 403', 'failed']], courses: ['CSEN 501', 'MATH 501'], eh: 'pending' },
  // ---- Dr. Heba Youssef
  { fullName: 'Lobna Raafat', studentId: '61-18210', major: 'DMET', semester: 5, gpa: 2.5, reasons: ['unattended_courses'], advisor: 'Dr. Heba Youssef', plan: 'not_started', failed: [['DMET 501', 'unattended']] },
  { fullName: 'Tamer Wahba', studentId: '58-18211', major: 'DMET', semester: 7, gpa: 2.1, reasons: ['more_than_two_failed'], advisor: 'Dr. Heba Youssef', plan: 'draft_complete', failed: [['CSEN 301', 'failed'], ['ELCT 301', 'failed'], ['CSEN 501', 'failed']], courses: ['!CSEN 301', '!ELCT 301', '!CSEN 501', 'CSEN 701', 'DMET 703'], prefs: true, note: 'not on probation, 1 h left: DMET 704 needs extra hours (can request)' },
  { fullName: 'Rania Fouad', studentId: '58-18212', major: 'CS', semester: 7, gpa: 1.4, reasons: ['transfer'], advisor: 'Dr. Heba Youssef', plan: 'processed', courses: ['CSEN 701', 'CSEN 703', 'DMET 502'], eh: 'paid', note: 'bachelor-project eligible' },
  // ---- Dr. Karim Adel
  { fullName: 'Ahmed Zaghloul', studentId: '61-18213', major: 'CS', semester: 5, gpa: 2.8, reasons: ['more_than_two_failed'], advisor: 'Dr. Karim Adel', plan: 'draft_missing', failed: [['CSEN 301', 'failed'], ['MATH 401', 'failed'], ['ELCT 401', 'failed']], courses: ['!CSEN 301', 'CSEN 501', 'MATH 501'], removal: [['CSEN 301', 'Pending']], prefs: true },
  { fullName: 'Esraa Sobhy', studentId: '64-18214', major: 'DMET', semester: 3, gpa: 2.3, reasons: ['transfer'], advisor: 'Dr. Karim Adel', plan: 'ready', courses: ['CSEN 301', 'ELCT 301'], slot: 'approved', eh: 'deferred' },
  { fullName: 'Mohanad Saad', studentId: '64-18215', major: 'CS', semester: 3, gpa: 2.0, reasons: ['unattended_courses'], advisor: 'Dr. Karim Adel', plan: 'change_pending', failed: [['EDPT 201', 'unattended']], courses: ['CSEN 301', 'ELCT 301'] },
  // ---- Dr. Nadia Fawzy (new advisor)
  { fullName: 'Alaa Shafik', studentId: '61-18216', major: 'CS', semester: 5, gpa: 2.6, reasons: ['more_than_two_failed'], advisor: 'Dr. Nadia Fawzy', plan: 'draft_empty', failed: [['MATH 401', 'failed'], ['CSEN 401', 'failed'], ['CSIS 402', 'failed']], prefs: true, note: 'MATH 401 is mandatory but not offered this term' },
  { fullName: 'Omnia Sabry', studentId: '58-18217', major: 'DMET', semester: 7, gpa: 2.2, reasons: ['transfer'], advisor: 'Dr. Nadia Fawzy', plan: 'pending_approval', courses: ['CSEN 701', 'DMET 703'], eh: 'pending' },
  { fullName: 'Hesham Barakat', studentId: '64-18218', major: 'CS', semester: 3, gpa: 2.4, reasons: ['unattended_courses'], advisor: 'Dr. Nadia Fawzy', plan: 'ready', failed: [['EDPT 201', 'unattended']], courses: ['CSEN 301', 'ELCT 301'], slot: 'rejected', eh: 'rejected', prefs: true },
  { fullName: 'Mai Abdelghany', studentId: '61-18221', major: 'CS', semester: 5, gpa: 2.5, reasons: ['more_than_two_failed'], advisor: 'Dr. Nadia Fawzy', plan: 'draft_issue', failed: [['CSEN 301', 'failed'], ['MATH 401', 'failed'], ['CSEN 403', 'failed']], courses: ['!CSEN 301', 'CSEN 501', 'DMET 502'], prefs: true, note: 'req 79: all groups chosen, 1 issue (DMET 502 needs CSEN 301): "Advisor must fix 1 issue before marking it ready"' },
  { fullName: 'Nermeen Tolba', studentId: '61-18219', major: 'DMET', semester: 5, gpa: 2.7, reasons: ['transfer'], advisor: 'Dr. Nadia Fawzy', plan: 'processed', courses: ['CSEN 501', 'MATH 501'] },
  // ---- Unassigned (the coordinator's "Assign advisor" demo; with Nada Essam from the main seed that makes 2)
  { fullName: 'Abdelrahman Hosni', studentId: '64-18220', major: 'CS', semester: 3, gpa: 2.9, reasons: ['transfer'], advisor: null, plan: 'not_started' },
];

// 8. advisor history: reassigned once, by the coordinator (from -> the student's current advisor)
const REASSIGNED = [
  { student: 'Khaled Ragheb', from: 'Dr. Mariam Khaled', reason: 'Balancing advisor load after the transfer intake.' },
  { student: 'Rowan Eid', from: 'Dr. Karim Adel', reason: 'Dr. Karim Adel is on leave until December.' },
  { student: 'Omnia Sabry', from: 'Dr. Heba Youssef', reason: 'Moved to the new advisor, Dr. Nadia Fawzy.' },
];

// 7. preferences (about half of the advising students: `prefs: true` above), rotated through these
const PREFERENCE_SETS = [
  { preferredDays: ['Sunday', 'Tuesday'], desiredDaysOff: ['Thursday'], preferredTimeRanges: [{ day: 'Any', start: '10:00', end: '15:15' }], note: 'I work part-time on Thursday afternoons.', priorityOrder: ['desiredDaysOff', 'preferredTimeRanges', 'preferredDays'] },
  { avoidedDays: ['Saturday'], avoidedTimeRanges: [{ day: 'Any', start: '15:45', end: '17:15' }], note: 'Long commute on Saturdays.', priorityOrder: ['avoidedDays', 'avoidedTimeRanges'] },
  { preferredGroups: [1], preferredDays: ['Monday', 'Wednesday'], desiredDaysOff: ['Saturday'], note: 'I want to stay with my friends in group 1.', priorityOrder: ['preferredGroups', 'desiredDaysOff', 'preferredDays'] },
  { preferredTimeRanges: [{ day: 'Any', start: '08:15', end: '13:15' }], avoidedDays: ['Thursday'], desiredDaysOff: ['Thursday'], note: 'Mornings only, please.', priorityOrder: ['preferredTimeRanges', 'desiredDaysOff', 'avoidedDays'] },
];

/* ============================================================== helpers ============================================================== */

/** Where the MONGO_URI points (host + database only, never the credentials). */
function describeUri(uri) {
  try {
    const u = new URL(uri.replace(/^mongodb(\+srv)?:/, 'http:'));
    return { host: u.host, db: u.pathname.replace('/', '') || '(default)', shared: /\+srv|mongodb\.net/i.test(uri) };
  } catch {
    return { host: '(unparsable)', db: '?', shared: true };
  }
}

async function confirm(dbName) {
  if (process.argv.includes('--yes') || process.env.npm_config_yes === 'true') return true;
  if (!process.stdin.isTTY) {
    console.error('Not an interactive terminal. Re-run with: npm run seed:demo -- --yes');
    return false;
  }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`\nThis ADDS demo data to "${dbName}" (nothing is deleted). Type the database name to continue: `);
  rl.close();
  return answer.trim() === dbName;
}

/** A staff or student account, found by email; created (with the seed password) when it doesn't exist. */
async function upsertUser(doc) {
  // students: the student ID is the natural key; a name already used by another account gets the ID in its email
  if (doc.student?.studentId) {
    const byId = await User.findOne({ 'student.studentId': doc.student.studentId });
    if (byId) return byId;
    if (await User.exists({ email: doc.email })) doc = { ...doc, email: doc.email.replace('@', `.${doc.student.studentId.replace('-', '')}@`) };
  }
  const existing = await User.findOne({ email: doc.email });
  if (existing) return existing;
  const created = await User.create({ ...doc, password: env.SEED_PASSWORD }); // create (not insert) so the password is hashed
  bump('users');
  return created;
}

/** Every session already in the term, for room clashes: "room|day|start". */
async function usedRoomsOf(termId) {
  const used = new Set();
  for (const o of await CourseOffering.find({ term: termId }).lean()) {
    for (const g of o.groups) for (const s of g.sessions) used.add(`${s.room}|${s.day}|${s.startTime}`);
  }
  return used;
}
const ROOMS = {
  lecture: ['H1', 'H2', 'H3', 'H4', 'H5'],
  tutorial: ['C7.201', 'C7.202', 'C7.203', 'C7.204', 'C7.205', 'C7.206', 'C7.207', 'C7.208', 'C7.209', 'C7.210'],
  lab: ['C7.Lab1', 'C7.Lab2', 'C7.Lab3', 'C7.Lab4', 'C7.Lab5', 'C7.Lab6'],
};
const CELLS = DAYS.flatMap((day) => GUC_SLOTS.map((s) => ({ day, startTime: s.start, endTime: s.end })));
/** A new group's sessions: one per 2 hours, on different days, in a room that is free then (no room clash). */
function makeSessions(type, hours, used, seed) {
  const count = Math.max(1, Math.ceil(hours / 2));
  const sessions = [];
  let cursor = (seed * 7) % CELLS.length;
  for (let i = 0; i < count; i++) {
    for (let step = 0; step < CELLS.length; step++) {
      const cell = CELLS[(cursor + step) % CELLS.length];
      if (sessions.some((s) => s.day === cell.day)) continue; // a group's sessions are on different days
      const room = ROOMS[type].find((r) => !used.has(`${r}|${cell.day}|${cell.startTime}`));
      if (!room) continue;
      used.add(`${room}|${cell.day}|${cell.startTime}`);
      sessions.push({ day: cell.day, startTime: cell.startTime, endTime: cell.endTime, room });
      cursor = (cursor + step + GUC_SLOTS.length + 1) % CELLS.length;
      break;
    }
  }
  if (sessions.length < count) throw new Error(`No free ${type} room left for a new group`);
  return sessions;
}
/** Add groups of `type` to an offering until it has `want` of them (numbered after the last one). */
function topUpGroups(offering, course, type, want, used) {
  const hours = course[`${type}Hours`] ?? 0;
  if (hours <= 0) return 0;
  let n = 0;
  while (offering.groups.filter((g) => g.type === type).length < want) {
    const next = Math.max(0, ...offering.groups.filter((g) => g.type === type).map((g) => g.groupNumber)) + 1;
    offering.groups.push({ type, groupNumber: next, sessions: makeSessions(type, hours, used, next + offering.groups.length), maxCapacity: CAPACITY[type], assignedCount: 0 });
    n += 1;
  }
  return n;
}


/* ============================================================== the run ============================================================== */

async function run() {
  if (isProd) throw new Error('Refusing to seed with NODE_ENV=production');
  const where = describeUri(env.MONGO_URI ?? '');
  console.log(`Target: ${where.host} / ${where.db}${where.shared ? '  (MongoDB Atlas / shared)' : ''}`);
  if (where.shared && !process.argv.includes('--allow-shared')) {
    console.error('Refusing: MONGO_URI points to a shared cluster. Run it against a local / test database, or add --allow-shared after announcing it to the team.');
    process.exitCode = 1;
    return;
  }
  await connectDB();
  if (!(await confirm(mongoose.connection.name))) {
    console.log('Cancelled. Nothing was changed.');
    process.exitCode = 1;
    return;
  }

  const collections = ['users', 'courseofferings', 'scheduletemplates', 'studentschedules', 'academicrecords', 'schedulingpreferences', 'slotchangerequests', 'mandatoryremovalrequests', 'extrahoursrequests', 'financialrecords', 'advisorassignments', 'scheduleactivities', 'notifications'];
  const countAll = async () => Object.fromEntries(await Promise.all(collections.map(async (c) => [c, await mongoose.connection.db.collection(c).countDocuments()])));
  const before = await countAll();

  const coordinator = await User.findOne({ role: 'coordinator' });
  const term = await Term.findOne({ isCurrent: true });
  if (!coordinator || !term) throw new Error('No coordinator or current term: run `npm run seed` first (this script only adds to it).');
  const courses = await Course.find().lean();
  const courseByCode = Object.fromEntries(courses.map((c) => [c.code, c]));

  /* ---------- 1. term dates ---------- */
  const termChanges = {};
  for (const [k, v] of Object.entries(TERM_DATES)) if (+term[k] !== +v) termChanges[k] = v;
  if (Object.keys(termChanges).length) {
    Object.assign(term, termChanges);
    await term.save();
    console.log(`  ✓ current term dates set: ${Object.keys(termChanges).join(', ')}`);
  }

  /* ---------- 2. offerings: new ones, then enough groups for every template ---------- */
  const used = await usedRoomsOf(term._id);
  for (const row of NEW_OFFERINGS) {
    const course = courseByCode[row.code];
    if (!course) throw new Error(`Course ${row.code} is not in the catalogue`);
    if (await CourseOffering.exists({ course: course._id, term: term._id })) continue;
    const offering = new CourseOffering({ course: course._id, term: term._id, instructors: row.instructors, eligibleGroups: course.recommendedFor, isPublished: true, groups: [] });
    topUpGroups(offering, course, 'lecture', 2, used);
    topUpGroups(offering, course, 'tutorial', 3, used);
    topUpGroups(offering, course, 'lab', 3, used);
    await offering.save();
    bump('courseofferings');
  }
  // 2b. mandatory courses offered this term (demoMandatoryOfferings.js): one missing mandatory course each for Lobna
  // Raafat, Rana Magdy and Hamza Wael. Only created when the course has no offering yet; rooms and times come from the
  // same `used` set, so nothing is double-booked.
  const MANDATORY_CODES = new Set(MANDATORY_OFFERINGS.map((m) => m.code));
  for (const [i, row] of MANDATORY_OFFERINGS.entries()) {
    const course = courseByCode[row.code];
    if (!course) {
      console.warn(`  ! ${row.code} skipped: not in the catalogue`);
      continue;
    }
    if (await CourseOffering.exists({ course: course._id, term: term._id })) continue;
    const plan = planGroups(course, row, used, i + 1);
    if (plan.error) {
      console.warn(`  ! ${row.code} skipped: ${plan.error}`);
      continue;
    }
    await CourseOffering.create({ course: course._id, term: term._id, instructors: row.instructors, eligibleGroups: course.recommendedFor, isPublished: true, groups: plan.groups });
    bump('courseofferings');
    console.log(`  ✓ ${row.code} offered (${plan.groups.length} groups): ${row.student} now has it to add`);
  }

  // every published offering: 2 lectures, and one own tutorial / lab per template that takes it (+ 1 spare)
  const published = await CourseOffering.find({ term: term._id, isPublished: true }).populate('course');
  const templatesTaking = (o) => TEMPLATES.filter((t) => o.eligibleGroups.some((e) => e.major === t.major && e.semester === t.semester)).length;
  let groupsAdded = 0;
  for (const o of published) {
    if (MANDATORY_CODES.has(o.course.code)) continue; // planned above (1-2 lectures, 2-3 tutorials)
    const need = templatesTaking(o);
    let n = topUpGroups(o, o.course, 'lecture', 2, used);
    if (need) {
      n += topUpGroups(o, o.course, 'tutorial', Math.max(3, need + 1), used);
      n += topUpGroups(o, o.course, 'lab', need + 1, used);
    }
    if (n) {
      await o.save();
      groupsAdded += n;
    }
  }
  if (groupsAdded) bump('groups (inside offerings)', groupsAdded);

  /* ---------- 3. templates ---------- */
  const offerings = await CourseOffering.find({ term: term._id, isPublished: true }).populate('course', 'code');
  const existingTemplates = await ScheduleTemplate.find({ term: term._id });
  const ownTaken = new Set(existingTemplates.flatMap((t) => t.entries.flatMap((e) => [e.tutorialGroup, e.labGroup]).filter(Boolean).map(String)));
  for (const row of TEMPLATES) {
    const studyGroup = studyGroupLabel(row);
    if (existingTemplates.some((t) => t.major === row.major && t.semester === row.semester && t.groupNumber === row.groupNumber)) continue;
    const ofs = offerings.filter((o) => o.eligibleGroups.some((e) => e.major === row.major && e.semester === row.semester)).sort((a, b) => a.course.code.localeCompare(b.course.code));
    const entries = ofs.length ? pickGroups(ofs, row.groupNumber, 0, ownTaken) : null;
    if (!entries) {
      console.warn(`  ! template ${studyGroup} skipped: no free clash-free tutorial / lab groups`);
      continue;
    }
    entries.forEach((e) => [e.tutorialGroup, e.labGroup].filter(Boolean).forEach((g) => ownTaken.add(String(g))));
    existingTemplates.push(await ScheduleTemplate.create({ term: term._id, major: row.major, semester: row.semester, groupNumber: row.groupNumber, studyGroup, isPublished: row.published, entries }));
    bump('scheduletemplates');
  }
  const templateByLabel = Object.fromEntries(existingTemplates.filter((t) => t.isPublished).map((t) => [t.studyGroup, t]));

  /* ---------- 4. normal students (~70% in a study group) ---------- */
  const demoNormals = [];
  for (const [c, combo] of COMBOS.entries()) {
    const [major, semester] = combo;
    const groups = Object.values(templateByLabel).filter((t) => t.major === major && t.semester === semester).sort((a, b) => a.groupNumber - b.groupNumber);
    if (!groups.length) continue; // no published template: nothing to top up
    const size = COHORT_SIZE[`${semester}${major}`];
    const cohort = await User.find({ role: 'student', 'student.studentType': 'normal', 'student.major': major, 'student.currentSemester': semester }).select('student').lean();
    const base = cohort.filter((u) => !DEMO_ID.test(u.student.studentId ?? ''));
    const demoCount = Math.min(MAX_PER_COHORT, Math.max(0, size - base.length));
    const inGroupNeeded = Math.max(0, Math.round(size * IN_GROUP_SHARE) - base.filter((u) => u.student.studyGroup).length);
    const perGroup = Object.fromEntries(groups.map((g) => [g.studyGroup, cohort.filter((u) => u.student.studyGroup === g.studyGroup).length]));
    for (let i = 0; i < demoCount; i++) demoNormals.push({ ...demoNormal(combo, c, i), inGroup: i < inGroupNeeded, groups, perGroup });
  }
  for (const s of demoNormals) {
    if (await User.exists({ 'student.studentId': s.studentId })) continue; // already added on an earlier run
    // the least-filled of the cohort's groups (ties: the lowest group number)
    const template = s.inGroup ? [...s.groups].sort((a, b) => s.perGroup[a.studyGroup] - s.perGroup[b.studyGroup] || a.groupNumber - b.groupNumber)[0] : null;
    if (template) s.perGroup[template.studyGroup] += 1;
    const user = await upsertUser({
      fullName: s.fullName,
      email: email(s.fullName),
      role: 'student',
      student: {
        studentId: s.studentId, studentType: 'normal', major: s.major, currentSemester: s.semester, gpa: s.gpa, academicStanding: 'good', completedHours: (s.semester - 1) * 30,
        ...(template && { studyGroup: template.studyGroup }),
        workflow: template ? { status: 'Schedule Assigned', blockingStep: null, updatedAt: new Date() } : { status: null, blockingStep: 'Coordinator must assign a schedule group', updatedAt: new Date() },
      },
    });
    if (template && !(await StudentSchedule.exists({ student: user._id, term: term._id }))) {
      await StudentSchedule.create({
        student: user._id, term: term._id, kind: 'standard', template: template._id, groupNumber: template.groupNumber, status: 'processed', processedAt: daysAgo(20),
        entries: template.entries.map((e) => ({ offering: e.offering, course: e.course, lectureGroup: e.lectureGroup, tutorialGroup: e.tutorialGroup, labGroup: e.labGroup, isMandatory: false })),
      });
      bump('studentschedules');
    }
  }

  /* ---------- 5. advisors ---------- */
  const advisorByName = {};
  for (const name of ADVISORS) {
    let a = await User.findOne({ role: 'advisor', fullName: name });
    if (!a) a = await upsertUser({ fullName: name, email: staffEmail(name), role: 'advisor', advisor: { inAdvisingSystem: true, addedAt: new Date() } });
    if (!a.advisor?.inAdvisingSystem) {
      await User.updateOne({ _id: a._id }, { $set: { 'advisor.inAdvisingSystem': true, 'advisor.addedAt': new Date() } });
    }
    advisorByName[name] = a;
  }

  /* ---------- 6. advising students: history, schedules (+ their courses and groups) ---------- */
  const allCourses = courses;
  const demo = {}; // name -> { user, row, schedule }
  for (const row of DEMO_ADVISING) {
    const advisor = row.advisor ? advisorByName[row.advisor] : null;
    const onProbation = row.gpa >= PROBATION_GPA;
    const user = await upsertUser({
      fullName: row.fullName,
      email: email(row.fullName),
      role: 'student',
      student: {
        studentId: row.studentId, studentType: 'advising', major: row.major, currentSemester: row.semester, gpa: row.gpa, academicStanding: onProbation ? 'probation' : 'good',
        consecutiveProbationSemesters: onProbation ? 1 : 0, advisingReasons: row.reasons, assignedAdvisor: advisor?._id ?? null, walletBalance: 2000,
        workflow: { status: 'Not Started', blockingStep: advisor ? 'Advisor must create the draft schedule' : 'Coordinator must assign an advisor', pendingRequestTypes: [], updatedAt: new Date() },
      },
    });

    // academic history: every course of earlier semesters passed (major's plan; UNDECLARED follows CS), except the failed ones
    if (!(await AcademicRecord.exists({ student: user._id }))) {
      const planMajor = row.major === 'UNDECLARED' ? 'CS' : row.major;
      const failedCodes = new Map((row.failed ?? []).map(([code, status]) => [code, status]));
      const earlier = allCourses.filter((c) => c.recommendedFor.some((r) => r.major === planMajor && r.semester < row.semester));
      const docs = earlier.map((c) => {
        const sem = Math.min(...c.recommendedFor.filter((r) => r.major === planMajor).map((r) => r.semester));
        const yearsBack = Math.ceil((row.semester - sem) / 2);
        const academicYear = `${2026 - yearsBack}/${2027 - yearsBack}`;
        const season = sem % 2 === 1 ? 'Winter' : 'Spring';
        const fail = failedCodes.get(c.code);
        return {
          student: user._id, course: c._id, courseCode: c.code, creditHours: c.creditHours, academicYear: fail ? '2025/2026' : academicYear, season: fail ? 'Spring' : season,
          grade: fail === 'unattended' ? 'F' : fail ? 'F' : ['A', 'B+', 'B', 'C+', 'A-'][c.code.length % 5], status: fail ?? 'passed',
        };
      });
      // a failed course that isn't in the earlier plan (e.g. a semester-4 course for a semester-5 student) still counts
      for (const [code, status] of failedCodes) {
        if (docs.some((d) => d.courseCode === code)) continue;
        const c = courseByCode[code];
        if (c) docs.push({ student: user._id, course: c._id, courseCode: code, creditHours: c.creditHours, academicYear: '2025/2026', season: 'Spring', grade: 'F', status });
      }
      await AcademicRecord.insertMany(docs);
      bump('academicrecords', docs.length);
      const completed = docs.filter((d) => d.status === 'passed').reduce((n, d) => n + d.creditHours, 0);
      await User.updateOne({ _id: user._id }, { $set: { 'student.completedHours': completed } });
    }

    // the schedule (none for "not started")
    let schedule = await StudentSchedule.findOne({ student: user._id, term: term._id });
    if (!schedule && row.plan !== 'not_started') {
      const wanted = (row.courses ?? []).map((c) => ({ code: c.replace('!', ''), mandatory: c.startsWith('!') }));
      const ofs = wanted.map((w) => offerings.find((o) => o.course.code === w.code)).filter(Boolean);
      // clash-free groups with a free seat (the Module 8 seed's picker, the API's clash rule); prefer high group numbers
      let entries = ofs.length ? pickGroups(ofs, 3, 1, new Set()) : [];
      if (!entries) {
        console.warn(`  ! ${row.fullName}: no clash-free combination, leaving some groups empty`);
        entries = ofs.map((o) => ({ offering: o._id, course: o.course._id, lectureGroup: null, tutorialGroup: null, labGroup: null }));
      }
      entries = entries.map((e) => ({ ...e, isMandatory: wanted.find((w) => offerings.find((o) => o._id.equals(e.offering))?.course.code === w.code)?.mandatory ?? false }));
      if (row.plan === 'draft_missing' && entries.length) {
        // groups missing on the last course: no tutorial and no lab chosen yet
        entries[entries.length - 1] = { ...entries[entries.length - 1], tutorialGroup: null, labGroup: null };
      }
      const status = { ready: 'ready_for_review', change_pending: 'ready_for_review', processed: 'processed' }[row.plan] ?? 'draft';
      schedule = await StudentSchedule.create({
        student: user._id, term: term._id, kind: 'advising', status, version: row.plan === 'reopened' ? 2 : 1,
        entries: row.plan === 'draft_empty' ? [] : entries, processedAt: status === 'processed' ? daysAgo(6) : null,
      });
      bump('studentschedules');
      // req 123: processing / reopening history, recorded like the actions record it
      if (status === 'processed' || row.plan === 'reopened') {
        await logActivity({ student: user, action: 'processed', scheduleVersion: 1, performedBy: advisor ?? coordinator });
        bump('scheduleactivities');
      }
      if (row.plan === 'reopened') {
        await logActivity({ student: user, action: 'reopened', scheduleVersion: 2, performedBy: coordinator, reason: 'CSEN 501 (unattended last term) must be added back as a mandatory course.' });
        bump('scheduleactivities');
      }
    }
    demo[row.fullName] = { user, row, schedule, advisor };
  }

  /* ---------- 7. preferences ---------- */
  let p = 0;
  for (const { user, row } of Object.values(demo)) {
    if (!row.prefs) continue;
    const set = PREFERENCE_SETS[p++ % PREFERENCE_SETS.length];
    if (await SchedulingPreference.exists({ student: user._id, term: term._id })) continue;
    await SchedulingPreference.create({ student: user._id, term: term._id, preferredDays: [], avoidedDays: [], preferredTimeRanges: [], avoidedTimeRanges: [], preferredGroups: [], desiredDaysOff: [], ...set, createdAt: daysAgo(10 + p), updatedAt: daysAgo(3 + p) });
    bump('schedulingpreferences');
  }

  /* ---------- 8. advisor history (req 14) ---------- */
  for (const { user, row, advisor } of Object.values(demo)) {
    if (!advisor || (await AdvisorAssignment.exists({ student: user._id }))) continue;
    const moved = REASSIGNED.find((r) => r.student === row.fullName);
    if (moved) {
      const from = advisorByName[moved.from];
      await AdvisorAssignment.create({ student: user._id, advisor: from._id, previousAdvisor: null, action: 'assigned', performedBy: coordinator._id, createdAt: daysAgo(40) });
      await AdvisorAssignment.create({ student: user._id, advisor: advisor._id, previousAdvisor: from._id, action: 'reassigned', reason: moved.reason, performedBy: coordinator._id, createdAt: daysAgo(12) });
      bump('advisorassignments', 2);
    } else {
      await AdvisorAssignment.create({ student: user._id, advisor: advisor._id, previousAdvisor: null, action: 'assigned', performedBy: coordinator._id, createdAt: daysAgo(30) });
      bump('advisorassignments');
    }
  }

  /* ---------- 9a. slot-change requests (Pending, Approved, Rejected, Withdrawn) ---------- */
  const offeringById = new Map(offerings.map((o) => [String(o._id), o]));
  for (const { user, row, schedule, advisor } of Object.values(demo)) {
    const kind = row.plan === 'change_pending' ? 'pending' : row.slot;
    if (!kind || !schedule?.entries?.length) continue;
    const entry = schedule.entries.find((e) => e.tutorialGroup);
    if (!entry) continue;
    if (await SlotChangeRequest.exists({ student: user._id, offering: entry.offering, slotType: 'tutorial', status: kind })) continue;
    const offering = offeringById.get(String(entry.offering));
    const others = schedule.entries.flatMap((e) => SLOT_FIELDS.map(([, f]) => e[f]).filter(Boolean)).filter((g) => String(g) !== String(entry.tutorialGroup));
    const taken = others.flatMap((gid) => offerings.flatMap((o) => o.groups.filter((g) => g._id.equals(gid)).flatMap((g) => g.sessions)));
    const replacement = offering.groups.find((g) => g.type === 'tutorial' && !g._id.equals(entry.tutorialGroup) && g.assignedCount < g.maxCapacity && !g.sessions.some((s) => taken.some((t) => sessionsOverlap(s, t))));
    const base = { student: user._id, schedule: schedule._id, term: term._id, advisor: advisor?._id ?? null, offering: entry.offering, course: entry.course, slotType: 'tutorial', currentGroup: entry.tutorialGroup, note: 'Tutorial clashes with my part-time job. Any morning tutorial works.' };
    if (kind === 'approved' && replacement) {
      await SlotChangeRequest.create({ ...base, status: 'approved', replacementGroup: replacement._id, responseNote: `Moved to tutorial ${replacement.groupNumber}.`, reviewedBy: advisor?._id, reviewedAt: daysAgo(2), createdAt: daysAgo(4) });
      // the approved change is in the schedule (the seats follow in the recount below)
      await StudentSchedule.updateOne({ _id: schedule._id, 'entries.offering': entry.offering }, { $set: { 'entries.$.tutorialGroup': replacement._id } });
    } else if (kind === 'rejected') {
      await SlotChangeRequest.create({ ...base, status: 'rejected', responseNote: 'No other tutorial fits your schedule without a clash.', reviewedBy: advisor?._id, reviewedAt: daysAgo(1), createdAt: daysAgo(3) });
    } else if (kind === 'withdrawn') {
      await SlotChangeRequest.create({ ...base, status: 'withdrawn', withdrawnAt: daysAgo(5), createdAt: daysAgo(7) });
    } else if (kind === 'pending') {
      await SlotChangeRequest.create({ ...base, status: 'pending', createdAt: daysAgo(1) });
    } else continue;
    bump('slotchangerequests');
  }

  /* ---------- 9b. mandatory-course removal requests (req 64 reasons) ---------- */
  const REASONS = { Pending: 'wrong_designation_makeup', Approved: 'deferral_over_157_hours', Rejected: 'deferral_restricted_pair' };
  for (const { user, row, advisor } of Object.values(demo)) {
    for (const [code, status] of row.removal ?? []) {
      if (await MandatoryRemovalRequest.exists({ student: user._id, courseCode: code, term: term._id })) continue;
      await MandatoryRemovalRequest.create({
        student: user._id, advisor: advisor._id, courseCode: code, reasonType: REASONS[status], term: term._id, status,
        reason: { Pending: 'The makeup grade was recorded under the wrong term.', Approved: 'Defer to next term: the student has already completed the required hours.', Rejected: 'Restricted CS/Math/Physics pair this term.' }[status],
        ...(status !== 'Pending' && { reviewedBy: coordinator._id, reviewedAt: daysAgo(2), coordinatorNotes: status === 'Approved' ? 'Approved: deferred to next term.' : 'Rejected: the pair is allowed this term.' }),
        createdAt: daysAgo(6),
      });
      bump('mandatoryremovalrequests');
    }
  }

  /* ---------- 9c. extra-hours requests + financial records (1,000 / 800 EGP per hour) ---------- */
  let ehNo = 0;
  for (const { user, row, advisor } of Object.values(demo)) {
    if (!row.eh) continue;
    const reference = `EH-D${String(++ehNo).padStart(2, '0')}`;
    if (await ExtraHoursRequest.exists({ reference })) continue;
    // one course that doesn't fit, by kind: a failed one is "repeated" (1,000), otherwise "new" (800)
    const code = row.semester >= 7 ? 'DMET 704' : row.semester === 5 ? 'DMET 502' : 'CSEN 501';
    const course = courseByCode[code];
    const kind = (row.failed ?? []).some(([c]) => c === code) ? 'repeated' : 'new';
    const hours = Math.min(3, course.creditHours);
    const pricePerHour = EXTRA_HOUR_PRICES[kind];
    const fresh = await User.findById(user._id);
    const checks = extraHoursChecks(fresh, hours);
    const amount = hours * pricePerHour;
    const decided = row.eh !== 'pending';
    const doc = {
      student: user._id, advisor: advisor?._id ?? null, term: term._id, reference, checks, amount,
      requestDetails: `${hours} extra hours for ${code}`,
      courses: [{ course: course._id, creditHours: hours, kind, pricePerHour, subtotal: amount }],
      status: { pending: 'pending', approved: 'approved', paid: 'paid', deferred: 'approved', rejected: 'rejected' }[row.eh],
      settlementStatus: { approved: SETTLEMENT_STATUSES.AWAITING_CHOICE, paid: SETTLEMENT_STATUSES.PAID, deferred: SETTLEMENT_STATUSES.DEFERRED }[row.eh] ?? null,
      ...(decided && { decision: { by: coordinator._id, at: daysAgo(3), note: row.eh === 'rejected' ? 'Rejected: the draft already has the hours this student needs.' : 'Approved.' } }),
      ...(row.eh === 'paid' && { settlementOption: SETTLEMENT_OPTIONS.PAY_NOW, activatedAt: daysAgo(2) }),
      ...(row.eh === 'deferred' && { settlementOption: SETTLEMENT_OPTIONS.NEXT_INSTALLMENT, activatedAt: daysAgo(2) }),
      createdAt: daysAgo(5),
    };
    const request = await ExtraHoursRequest.create(doc);
    bump('extrahoursrequests');
    const number = reference.slice(3);
    if (row.eh === 'paid') {
      await FinancialRecord.create({
        request: request._id, student: user._id, amount, settlementOption: SETTLEMENT_OPTIONS.PAY_NOW, method: PAYMENT_METHODS.WALLET, status: FINANCIAL_STATUSES.PAID,
        reference: `PAY-${number}`, paidAt: daysAgo(2), history: [{ status: FINANCIAL_STATUSES.PAID, at: daysAgo(2), by: user._id }], createdAt: daysAgo(2),
      });
      bump('financialrecords');
    } else if (row.eh === 'deferred') {
      await FinancialRecord.create({
        request: request._id, student: user._id, amount, settlementOption: SETTLEMENT_OPTIONS.NEXT_INSTALLMENT, status: FINANCIAL_STATUSES.OUTSTANDING,
        reference: `DEF-${number}`, installment: { label: 'Spring 2026/2027 installment' }, confirmedAt: daysAgo(2), history: [{ status: FINANCIAL_STATUSES.OUTSTANDING, at: daysAgo(2), by: user._id }], createdAt: daysAgo(2),
      });
      bump('financialrecords');
    }
  }

  /* ---------- seats: recount every current-term group from the real schedules ---------- */
  const counts = new Map();
  for (const s of await StudentSchedule.find({ term: term._id }).select('entries').lean()) {
    for (const e of s.entries) for (const [, f] of SLOT_FIELDS) if (e[f]) counts.set(String(e[f]), (counts.get(String(e[f])) ?? 0) + 1);
  }
  const tutorials = [];
  for (const o of await CourseOffering.find({ term: term._id })) {
    let changed = false;
    for (const g of o.groups) {
      const real = counts.get(String(g._id)) ?? 0;
      if (g.assignedCount !== real) {
        g.assignedCount = real;
        changed = true;
      }
      if (g.maxCapacity < real) {
        g.maxCapacity = real; // never below what is really taken
        changed = true;
      }
      if (o.isPublished && g.type === 'tutorial') tutorials.push({ o, g });
    }
    if (changed) await o.save();
  }
  // one FULL tutorial and one NEARLY full one (1 seat left), from real students: the two fullest tutorials get a
  // smaller room (capacity = students in it, or + 1)
  tutorials.sort((a, b) => b.g.assignedCount - a.g.assignedCount || a.o.course.toString().localeCompare(b.o.course.toString()));
  const [fullOne, nearOne] = tutorials.filter((t) => t.g.assignedCount >= 2);
  for (const [t, cap] of [
    [fullOne, (x) => x.g.assignedCount],
    [nearOne, (x) => x.g.assignedCount + 1],
  ]) {
    if (!t) continue;
    if (t.g.maxCapacity !== cap(t)) {
      t.g.maxCapacity = cap(t);
      await t.o.save();
    }
  }

  /* ---------- workflow: DERIVED from the records above (req 6) ---------- */
  for (const { user, advisor } of Object.values(demo)) {
    const [fresh, schedule, pendingEh, pendingRemoval, reopened] = await Promise.all([
      User.findById(user._id),
      StudentSchedule.findOne({ student: user._id, term: term._id }),
      ExtraHoursRequest.exists({ student: user._id, status: 'pending' }),
      MandatoryRemovalRequest.exists({ student: user._id, status: 'Pending' }),
      ScheduleActivity.exists({ student: user._id, action: 'reopened' }),
    ]);
    let status;
    let blockingStep;
    if (!schedule) {
      status = 'Not Started';
      blockingStep = advisor ? 'Advisor must create the draft schedule' : 'Coordinator must assign an advisor';
    } else if (schedule.status === 'processed') ({ status, blockingStep } = WORKFLOW.PROCESSED);
    else if (schedule.status === 'ready_for_review') ({ status, blockingStep } = WORKFLOW.READY);
    else if (pendingEh) {
      status = 'Pending Approval';
      blockingStep = 'Coordinator must decide the extra-hours request';
    } else if (reopened && schedule.version > 1) ({ status, blockingStep } = WORKFLOW.REOPENED);
    else {
      const { issues } = await validateSchedule(schedule, fresh);
      status = 'Draft';
      blockingStep = draftBlockingStep(schedule, issues); // the draft builder's own rule
    }
    const types = [...(pendingEh ? [PENDING_REQUEST_TYPES.EXTRA_HOURS] : []), ...(pendingRemoval ? [PENDING_REQUEST_TYPES.MANDATORY_REMOVAL] : [])];
    await User.updateOne(
      { _id: user._id },
      { $set: { 'student.workflow.status': status, 'student.workflow.blockingStep': blockingStep, 'student.workflow.pendingRequestTypes': types, 'student.workflow.updatedAt': schedule?.updatedAt ?? new Date() } }
    );
    await syncSlotChangeWorkflow(user._id); // a pending slot change: "Change Request Pending" (same rule as the API)
  }

  /* ---------- 10. notifications for the advisors and students involved ---------- */
  const notify = async (userId, type, title, message, link) => {
    if (await Notification.exists({ user: userId, type, title, link })) return;
    await Notification.create({ user: userId, type, title, message, link, sender: 'GUC Scheduling', createdAt: daysAgo(1) });
    bump('notifications');
  };
  for (const { user, row, advisor, schedule } of Object.values(demo)) {
    if (advisor) await notify(advisor._id, 'advisor_assigned', `New advising student: ${row.fullName}`, `${row.fullName} (${row.studentId}) was assigned to you.`, `/advising-students/${user._id}`);
    if (advisor) await notify(user._id, 'advisor_assigned', 'Your advisor', `${advisor.fullName} is now your advisor.`, '/profile');
    if (schedule?.status === 'ready_for_review') await notify(user._id, 'schedule_ready', 'Your schedule is ready for review', 'Check it and ask for slot changes before the advising deadline.', '/my-schedule');
    if (schedule?.status === 'processed') await notify(user._id, 'schedule_processed', 'Your schedule is final', 'Your schedule for this term was processed.', '/my-schedule');
    if (row.plan === 'change_pending' && advisor) await notify(advisor._id, 'slot_change_requested', `Slot-change request from ${row.fullName}`, 'A tutorial change waits for your decision.', `/slot-change-requests?status=pending&search=${row.studentId}`);
    if (row.plan === 'reopened') await notify(user._id, 'schedule_reopened', 'Your schedule was reopened', 'Your advisor will update it and mark it ready again.', '/my-schedule');
  }

  /* ---------- report ---------- */
  const after = await countAll();
  console.log('\nAdded this run (per collection):');
  for (const c of collections) {
    const d = after[c] - before[c];
    console.log(`  ${c.padEnd(26)} ${d >= 0 ? '+' : ''}${d}`);
  }
  if (added['groups (inside offerings)']) console.log(`  groups (inside offerings)  +${added['groups (inside offerings)']}`);

  console.log('\nNormal students per cohort (all, incl. the main seed):');
  for (const [major, semester] of [...COMBOS, ['DMET', 9], ['CS', 9]]) {
    const cohort = await User.find({ role: 'student', 'student.studentType': 'normal', 'student.major': major, 'student.currentSemester': semester }).select('student.studyGroup').lean();
    if (!cohort.length) continue;
    const by = {};
    for (const u of cohort) by[u.student.studyGroup ?? 'no group'] = (by[u.student.studyGroup ?? 'no group'] ?? 0) + 1;
    const tpl = await ScheduleTemplate.find({ term: term._id, major, semester }).sort({ groupNumber: 1 }).lean();
    console.log(`  ${`${semester}${major}`.padEnd(6)} ${String(cohort.length).padStart(2)} students  ${Object.entries(by).sort().map(([k, v]) => `${k} ${v}`).join(' · ').padEnd(44)} templates: ${tpl.map((t) => t.studyGroup + (t.isPublished ? '' : ' (draft)')).join(', ') || 'none'}`);
  }
  console.log('\nAdvising students per advisor (all, incl. the main seed):');
  for (const a of [...(await User.find({ role: 'advisor', 'advisor.inAdvisingSystem': true }).lean()), { _id: null, fullName: 'Unassigned' }]) {
    console.log(`  ${a.fullName.padEnd(20)} ${await User.countDocuments({ role: 'student', 'student.studentType': 'advising', 'student.assignedAdvisor': a._id })}`);
  }

  const pw = env.SEED_PASSWORD;
  const accounts = [
    ['admin', 'admin@guc.edu.eg', 'terms, catalogue, offerings (DMET 502 / 704 new), full + nearly-full tutorial'],
    ['coordinator', 'coordinator@guc.edu.eg', 'Advising students (Needs action), assign Abdelrahman Hosni, process, extra hours, removals'],
    ...ADVISORS.map((n) => ['advisor', advisorByName[n].email, `${n}: their advising students across every status`]),
    ['advising student', email('Bassel Ghoneim'), 'ready for review: My schedule + slot-change request'],
    ['advising student', email('Rania Fouad'), 'processed schedule, paid extra hours, bachelor-eligible'],
    ['normal student', (await User.findOne({ 'student.studentId': demoNormal(COMBOS[2], 2, 0).studentId }))?.email ?? '-', 'in a study group (7CS): weekly schedule + swap'],
  ];
  console.log(`\nLogins (password: ${pw}):`);
  console.log('  role               email                                   show');
  for (const [role, mail, what] of accounts) console.log(`  ${role.padEnd(18)} ${mail.padEnd(39)} ${what}`);

  console.log('\nGood demo students:');
  for (const { row } of Object.values(demo)) {
    console.log(`  ${row.fullName.padEnd(20)} ${(row.advisor ?? 'Unassigned').padEnd(18)} ${row.plan.padEnd(16)} ${row.note ?? ''}`);
  }
}

run()
  .catch((err) => {
    console.error('Demo seed failed:', err);
    process.exitCode = 1;
  })
  .finally(() => disconnectDB());
