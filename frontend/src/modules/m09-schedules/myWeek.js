import { DAYS, GUC_SLOTS } from '../../constants/enums';

/**
 * MODULE 9 (reqs 31-33): helpers for the student's "My week" page.
 * The schedule API (GET /api/schedules/me) returns
 *   { term, status, processedAt, courses: [{ courseId, courseCode, courseName, credits, instructors,
 *                                            slots: [{ day, slot, startTime, endTime, type, groupNumber, room }] }] }
 */

export const TYPE_LABELS = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };
const TYPE_ORDER = ['lecture', 'tutorial', 'lab'];

/** "L1" for lecture 1, "T07" for tutorial 7, "P07" for lab (practical) 7. */
export function groupCode(type, groupNumber) {
  if (groupNumber == null) return '';
  if (type === 'lecture') return `L${groupNumber}`;
  return `${type === 'lab' ? 'P' : 'T'}${String(groupNumber).padStart(2, '0')}`;
}

/** One colour per course (the 5 --course-N tokens; a 6th course reuses the 1st colour). */
export const courseTone = (index) => (index % 5) + 1;

/** Index (0-4) of the GUC slot a session sits in, or -1 when its time matches none. */
export function slotIndexOf(s) {
  if (s.startTime && s.endTime) return GUC_SLOTS.findIndex((g) => s.startTime < g.end && g.start < s.endTime);
  return s.slot ? s.slot - 1 : -1;
}

/**
 * The schedule's courses -> what the page draws:
 *   courses:  [{ id, code, name, credits, instructors, tone }]
 *   sessions: [{ key, courseId, code, name, type, groupNumber, day, dayIndex, slotIndex, startTime, endTime, room, tone }]
 *             sorted by day (Saturday first) then time
 */
export function buildWeek(schedule) {
  const courses = (schedule?.courses ?? []).map((c, i) => ({
    id: String(c.courseId),
    code: c.courseCode,
    name: c.courseName,
    credits: c.credits ?? 0,
    instructors: c.instructors ?? [],
    tone: courseTone(i),
    slots: c.slots ?? [],
  }));
  const sessions = courses
    .flatMap((c) =>
      c.slots.map((s, k) => {
        const slotIndex = slotIndexOf(s);
        return {
          key: `${c.id}-${s.type}-${s.day}-${s.startTime ?? s.slot}-${k}`,
          courseId: c.id,
          code: c.code,
          name: c.name,
          type: s.type,
          groupNumber: s.groupNumber,
          day: s.day,
          dayIndex: DAYS.indexOf(s.day),
          slotIndex,
          startTime: s.startTime ?? GUC_SLOTS[slotIndex]?.start,
          endTime: s.endTime ?? GUC_SLOTS[slotIndex]?.end,
          room: s.room,
          instructor: s.instructor,
          tone: c.tone,
        };
      })
    )
    .sort((a, b) => a.dayIndex - b.dayIndex || String(a.startTime).localeCompare(String(b.startTime)) || TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type));
  return { courses: courses.map(({ slots, ...c }) => c), sessions };
}

/** The teaching days with no class: ["Thursday"]. */
export const daysOff = (sessions) => DAYS.filter((d) => !sessions.some((s) => s.day === d));

/** "Thursday is your day off", "Wednesday and Thursday are your days off", or "" */
export function dayOffText(days) {
  if (days.length === 0) return '';
  if (days.length === 1) return `${days[0]} is your day off`;
  return `${days.slice(0, -1).join(', ')} and ${days.at(-1)} are your days off`;
}
