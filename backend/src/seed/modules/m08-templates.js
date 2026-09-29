import { CourseOffering, ScheduleTemplate, StudentSchedule, SchedulingPreference, User } from '../../models/index.js';
import { STUDENT_TYPES } from '../../constants/enums.js';

/**
 * Seed data for Schedule Templates & Preferences (Module 8). Only this module's owner edits this file.
 * ctx = { users, advisors, advisingStudents, normalStudents, admin, coordinator, courses, courseByCode, terms, currentTerm }
 *
 * Runs AFTER Module 7, and builds everything from its PUBLISHED offerings in the current term:
 *  - one standard template per major + semester + group (req 28), with clash-free lecture/tutorial/lab groups
 *  - every normal student assigned to their group's template: a processed StudentSchedule, seats taken with
 *    atomic $inc, workflow status 'Schedule Assigned' (req 30)
 *  - 7CS1 / 7CS2 / 7CS3 share the same course set, so Omar Khalil (7CS1) has swap destinations (req 34);
 *    7DMET groups have a different course set, so they are correctly excluded
 *  - preferences for 3 advising students (reqs 57, 58). Youssef Ibrahim has none on purpose, so the
 *    "no preferences yet" state and a first submission can both be demoed.
 *
 * You only edit the two tables below.
 */

// One row = one template. Its courses are the published offerings eligible for that major + semester.
const TEMPLATES = [
  // ---- Semester 7 ----
  { major: 'CS', semester: 7, groupNumber: 1, published: true },
  { major: 'CS', semester: 7, groupNumber: 2, published: true },
  { major: 'CS', semester: 7, groupNumber: 3, published: true }, // no students: an extra swap destination
  { major: 'DMET', semester: 7, groupNumber: 1, published: true },
  { major: 'DMET', semester: 7, groupNumber: 2, published: true },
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

// ---------------------------------------------------------------- helpers (you don't need to edit these)

const SLOT_TYPES_IN_ENTRY = [
  ['lecture', 'lectureGroup'],
  ['tutorial', 'tutorialGroup'],
  ['lab', 'labGroup'],
];

/** "7CS3": the display label of a template, the same format as User.student.studyGroup. */
export const studyGroupLabel = ({ semester, major, groupNumber }) => `${semester}${major}${groupNumber}`;

/** Two sessions clash when they are on the same day and their times overlap ("HH:mm" strings compare correctly). */
const clashes = (a, b) => a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;

/** Groups of one type, starting from the preferred group number and wrapping round, so groups spread out. */
function rotated(groups, prefer) {
  const sorted = [...groups].sort((a, b) => a.groupNumber - b.groupNumber);
  const start = sorted.length ? (prefer - 1) % sorted.length : 0;
  return [...sorted.slice(start), ...sorted.slice(0, start)];
}

/**
 * Picks one lecture, tutorial and lab group per offering (when the offering has that type) so that no two
 * sessions in the template clash and every chosen group still has `seatsNeeded` free seats.
 * Backtracking: small inputs (2-3 offerings, a few groups each), so it is instant.
 */
export function pickGroups(offerings, prefer, seatsNeeded) {
  const picks = []; // [{ offering, type, field, candidates }]
  for (const offering of offerings) {
    for (const [type, field] of SLOT_TYPES_IN_ENTRY) {
      const candidates = rotated(
        offering.groups.filter((g) => g.type === type && g.maxCapacity - g.assignedCount >= seatsNeeded),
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

  // Normal students grouped by study group label ("7CS1" -> [students])
  const studentsByGroup = {};
  for (const s of ctx.normalStudents) (studentsByGroup[s.student.studyGroup] ||= []).push(s);

  // ---- Templates (req 28) ----
  const position = {}; // per semester, so tutorials of 7CS1 / 7CS2 / 7CS3 / 7DMET1... differ where possible
  const templateDocs = TEMPLATES.map((row) => {
    const studyGroup = studyGroupLabel(row);
    const ofs = offeringsFor(offerings, row.major, row.semester);
    if (ofs.length === 0) throw new Error(`Module 8 seed: no published offerings for ${row.major} semester ${row.semester}`);

    position[row.semester] = (position[row.semester] || 0) + 1;
    const seats = row.published ? (studentsByGroup[studyGroup] || []).length : 0;
    const entries = pickGroups(ofs, position[row.semester], seats);
    if (!entries) throw new Error(`Module 8 seed: cannot build a clash-free template for ${studyGroup} from Module 7's offerings`);

    // Count these seats in memory too, so a later template sharing the same group sees them as taken
    for (const entry of entries) {
      const offering = ofs.find((o) => o._id.equals(entry.offering));
      for (const [, field] of SLOT_TYPES_IN_ENTRY) {
        if (entry[field]) offering.groups.id(entry[field]).assignedCount += seats;
      }
    }

    return { term: term._id, major: row.major, semester: row.semester, groupNumber: row.groupNumber, studyGroup, isPublished: row.published, entries };
  });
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
}
