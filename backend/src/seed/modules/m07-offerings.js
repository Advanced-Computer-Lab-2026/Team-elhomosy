import { CourseOffering } from '../../models/index.js';
import { DAYS, GUC_SLOTS } from '../../constants/enums.js';

/**
 * Seed data for Course Offerings (Module 7). Only this module's owner edits this file.
 * ctx = { users, advisors, advisingStudents, normalStudents, admin, coordinator, courses, courseByCode, terms, currentTerm }
 *
 * Creates offerings for the CURRENT term (Winter): semesters 3, 5 and 7 (Module 8 builds templates from them) plus a few of semester 9.
 * Most are published; two are drafts, so the "Drafts" tab and the publish button have something to work on.
 *
 * You only edit the table below. The helpers underneath turn each row into groups with times and rooms.
 */

// One row = one offering.   L / T / LAB = how many lecture / tutorial / lab GROUPS it has.
const OFFERINGS = [
  // ---- Semester 3 ----
  { code: 'CSEN 301', instructors: ['Dr. Amr Talaat'], published: true, L: 2, T: 5, LAB: 3 },
  { code: 'ELCT 301', instructors: ['Dr. Sherif Nagy'], published: true, L: 2, T: 4, LAB: 3 },
  { code: 'MATH 301', instructors: ['Dr. Hoda Ghali'], published: false, L: 1, T: 5, LAB: 0 }, // DRAFT
  // ---- Semester 5 ----
  // Module 8 needs one tutorial/lab group per study group (4 groups in semester 5) + 2 spare ones to switch to
  { code: 'CSEN 501', instructors: ['Dr. Wael Khalil'], published: true, L: 2, T: 6, LAB: 6 },
  { code: 'MATH 501', instructors: ['Dr. Laila Abdel Hamid'], published: true, L: 2, T: 6, LAB: 0 },
  { code: 'CSEN 503', instructors: ['Dr. Tamer Fouad'], published: false, L: 1, T: 4, LAB: 0 }, // DRAFT
  // ---- Semester 7 ----
  // Module 8 needs one tutorial group per study group (+ spares to switch to): CSEN 701 is taken by 7CS1-3 AND
  // 7DMET1-3 (6 + 1 spare), CSEN 703 by 7CS1-3 (3 + 2 spare). DMET 703 has NO spare on purpose: 7DMET1-3 own all 3,
  // so the "take a group another study group owns" flow can be demoed.
  { code: 'CSEN 701', instructors: ['Dr. Mona Yehia', 'Dr. Ehab Ramzy'], published: true, L: 2, T: 7, LAB: 0 },
  { code: 'CSEN 703', instructors: ['Dr. Rania Salem'], published: true, L: 2, T: 5, LAB: 0 },
  { code: 'DMET 703', instructors: ['Dr. Yasser Sabry'], published: true, L: 2, T: 3, LAB: 0 },
  // ---- Semester 9 (appended last, so the rows above keep the same days, times and rooms) ----
  // The courses Hamza Wael (CS) and Rana Magdy (DMET) are taking this term, so each has a valid, complete draft schedule.
  { code: 'CSEN 901', instructors: ['Dr. Karim Zaki'], published: true, L: 1, T: 2, LAB: 0 },
  { code: 'CSEN 903', instructors: ['Dr. Nadia Fathy'], published: true, L: 0, T: 0, LAB: 2 },
  { code: 'DMET 901', instructors: ['Dr. Sara Wahba'], published: true, L: 1, T: 2, LAB: 0 },
  { code: 'DMET 902', instructors: ['Dr. Hany Rizk'], published: true, L: 1, T: 2, LAB: 0 },
  { code: 'DMET 904', instructors: ['Dr. Dina Lotfy'], published: true, L: 0, T: 0, LAB: 2 },
];

export const CAPACITY = { lecture: 300, tutorial: 25, lab: 20 };

// Demo numbers so the "Assigned / Left" columns show something (no real students are behind them).
// Kept on high group numbers on purpose, so Module 8's templates are unlikely to use these groups.
const DEMO_ASSIGNED = {
  'CSEN 301': { 'lecture 1': 240, 'tutorial 5': 25 /* FULL */, 'tutorial 4': 22 },
};

// ---------------------------------------------------------------- helpers (you don't need to edit these)

// Every weekly time a session can start: 6 days x 5 GUC slots = 30 cells.
export const CELLS = DAYS.flatMap((day) => GUC_SLOTS.map((s) => ({ day, startTime: s.start, endTime: s.end })));
export const ROOMS = {
  lecture: ['H1', 'H2', 'H3', 'H4'],
  tutorial: ['C7.201', 'C7.202', 'C7.203', 'C7.204', 'C7.205', 'C7.206', 'C7.207', 'C7.208'],
  lab: ['C7.Lab1', 'C7.Lab2', 'C7.Lab3', 'C7.Lab4'],
};

/**
 * Picks the next free (day, time, room). It walks around the week, so sessions spread out instead of
 * all landing on Saturday morning, and it never uses the same room at the same time twice.
 */
/** preUsed = cells already taken ("room|day|start"), so a later seed can add offerings to a term without room clashes. */
export function makeAllocator(preUsed = []) {
  const used = new Set(preUsed);
  let cursor = 0;
  return {
    next(type) {
      for (let step = 0; step < CELLS.length; step++) {
        const cell = CELLS[(cursor + step) % CELLS.length];
        const room = ROOMS[type].find((r) => !used.has(`${r}|${cell.day}|${cell.startTime}`));
        if (room) {
          used.add(`${room}|${cell.day}|${cell.startTime}`);
          cursor = (cursor + step + 1) % CELLS.length;
          return { day: cell.day, startTime: cell.startTime, endTime: cell.endTime, room };
        }
      }
      throw new Error(`Seed ran out of free ${type} rooms. Add more rooms to ROOMS.`);
    },
    skipToNextDay() {
      cursor = (cursor + GUC_SLOTS.length) % CELLS.length; // same slot, next day
    },
  };
}

// "2 hours = 1 session": a 4-hour course meets twice a week, a 2-hour course once.
export const sessionsPerWeek = (hours) => Math.max(1, Math.ceil(hours / 2));

export default async function seed(ctx) {
  const alloc = makeAllocator();

  const docs = OFFERINGS.map((row) => {
    const course = ctx.courseByCode[row.code];
    if (!course) throw new Error(`Module 7 seed: course "${row.code}" is not in seed/data/courses.js`);

    const hours = { lecture: course.lectureHours, tutorial: course.tutorialHours, lab: course.labHours };
    const counts = { lecture: row.L, tutorial: row.T, lab: row.LAB };
    const groups = [];

    for (const type of ['lecture', 'tutorial', 'lab']) {
      for (let n = 1; n <= counts[type]; n++) {
        const sessions = [];
        for (let i = 0; i < sessionsPerWeek(hours[type]); i++) {
          if (i > 0) alloc.skipToNextDay(); // a group's 2nd session is on another day
          sessions.push(alloc.next(type));
        }
        groups.push({
          type,
          groupNumber: n,
          sessions,
          maxCapacity: CAPACITY[type],
          assignedCount: DEMO_ASSIGNED[row.code]?.[`${type} ${n}`] ?? 0,
        });
      }
    }

    return {
      course: course._id,
      term: ctx.currentTerm._id,
      instructors: row.instructors,
      eligibleGroups: course.recommendedFor.map(({ major, semester }) => ({ major, semester })),
      isPublished: row.published,
      groups,
    };
  });

  await CourseOffering.insertMany(docs);
}