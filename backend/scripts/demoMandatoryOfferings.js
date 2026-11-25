/**
 * Demo data (used by scripts/seedDemo.js): a few more MANDATORY courses OFFERED this term, so the "Mandatory" box in
 * Choose courses has something to add. Pure: it only PLANS the groups (no database writes), so it can be checked on its
 * own; seedDemo.js creates the offerings that don't exist yet.
 *
 * Each course is the one missing mandatory course of exactly one advising student (and of nobody whose demo state must
 * stay as it is), so offering it gives that student one course to ADD:
 *   DMET 501  Lobna Raafat   (DMET 5, unattended)       a semester-5 course: a Winter course
 *   MNGT 601  Rana Magdy     (DMET 9, failed)           humanities, offered in both terms
 *   CSEN 702  Hamza Wael     (CS 9, failed)             a semester-7 course: a Winter course
 * Groups follow the existing offerings: lecture H1-H5 (300 seats), tutorial C7.201-210 (25), lab C7.Lab1-6 (20);
 * one session per 2 hours, a group's sessions on different days; no two groups of the same offering at the same time,
 * and never a room that is already taken at that time (any offering of the term).
 */
import { DAYS, GUC_SLOTS } from '../src/constants/enums.js';

export const MANDATORY_OFFERINGS = [
  { code: 'DMET 501', instructors: ['Dr. Hoda Gaber'], lectures: 1, tutorials: 3, student: 'Lobna Raafat' },
  { code: 'MNGT 601', instructors: ['Dr. Sameh Fouad'], lectures: 2, tutorials: 0, student: 'Rana Magdy' }, // lectures only (no tutorial hours)
  { code: 'CSEN 702', instructors: ['Dr. Laila Nour'], lectures: 1, tutorials: 2, student: 'Hamza Wael' },
];

const ROOMS = {
  lecture: ['H1', 'H2', 'H3', 'H4', 'H5'],
  tutorial: ['C7.201', 'C7.202', 'C7.203', 'C7.204', 'C7.205', 'C7.206', 'C7.207', 'C7.208', 'C7.209', 'C7.210'],
  lab: ['C7.Lab1', 'C7.Lab2', 'C7.Lab3', 'C7.Lab4', 'C7.Lab5', 'C7.Lab6'],
};
const CAPACITY = { lecture: 300, tutorial: 25, lab: 20 };
const CELLS = DAYS.flatMap((day) => GUC_SLOTS.map((s) => ({ day, startTime: s.start, endTime: s.end })));

/** Every session already in the term, by room and time: "room|day|start". */
export function usedRooms(offerings) {
  const used = new Set();
  for (const o of offerings) for (const g of o.groups ?? []) for (const s of g.sessions ?? []) used.add(`${s.room}|${s.day}|${s.startTime}`);
  return used;
}

/**
 * The groups of one new offering: { groups: [...] } or { error } if no free room/time is left.
 * course: { code, lectureHours, tutorialHours, labHours } · plan: { lectures, tutorials } · used: usedRooms(...) (updated)
 */
export function planGroups(course, plan, used, seed = 0) {
  const groups = [];
  const takenHere = new Set(); // "day|start" of this offering's own sessions: its groups never overlap each other
  const counts = { lecture: plan.lectures, tutorial: plan.tutorials, lab: (course.labHours ?? 0) > 0 ? plan.tutorials : 0 };
  let cursor = (seed * 11) % CELLS.length;
  for (const type of ['lecture', 'tutorial', 'lab']) {
    const hours = course[`${type}Hours`] ?? 0;
    if (hours <= 0) continue;
    for (let n = 1; n <= counts[type]; n++) {
      const per = Math.max(1, Math.ceil(hours / 2));
      const sessions = [];
      for (let i = 0; i < per; i++) {
        let placed = false;
        for (let step = 0; step < CELLS.length && !placed; step++) {
          const cell = CELLS[(cursor + step) % CELLS.length];
          if (sessions.some((s) => s.day === cell.day)) continue; // a group's sessions on different days
          if (takenHere.has(`${cell.day}|${cell.startTime}`)) continue; // no clash with this offering's other groups
          const room = ROOMS[type].find((r) => !used.has(`${r}|${cell.day}|${cell.startTime}`));
          if (!room) continue;
          used.add(`${room}|${cell.day}|${cell.startTime}`);
          takenHere.add(`${cell.day}|${cell.startTime}`);
          sessions.push({ day: cell.day, startTime: cell.startTime, endTime: cell.endTime, room });
          cursor = (cursor + step + GUC_SLOTS.length + 2) % CELLS.length;
          placed = true;
        }
        if (!placed) return { error: `no free ${type} room and time left for ${course.code}` };
      }
      groups.push({ type, groupNumber: n, sessions, maxCapacity: CAPACITY[type], assignedCount: 0 });
    }
  }
  return { groups };
}
