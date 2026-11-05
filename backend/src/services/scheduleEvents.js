import { DAYS, UNIVERSITY_TIMEZONE } from '../constants/enums.js';

/**
 * Module 2 (req 116): turns a processed StudentSchedule into calendar events.
 * Pure functions (no database, no network) so they are easy to test.
 *
 * One event per weekly session of every assigned lecture / tutorial / lab group. Each event repeats weekly
 * from the first matching weekday on or after the term's teachingStart until teachingEnd, in the university
 * timezone, and lists course code and name, slot type, time, room and the instructor when there is one.
 *
 * The schedule must be populated like Module 9 does it:
 *   StudentSchedule.findOne(...).populate('term').populate({ path: 'entries.offering', populate: { path: 'course' } })
 */

const SLOT_LABELS = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };
const JS_WEEKDAY = { Sunday: 0, Monday: 1, Tuesday: 2, Wednesday: 3, Thursday: 4, Friday: 5, Saturday: 6 };
const DAY_ORDER = Object.fromEntries(DAYS.map((d, i) => [d, i]));

const pad = (n) => String(n).padStart(2, '0');

/** Term dates are stored as calendar days (midnight UTC), so read them in UTC: 2026-09-19 stays 2026-09-19. */
function dayParts(date) {
  const d = new Date(date);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate() };
}
const isoDay = ({ y, m, d }) => `${y}-${pad(m + 1)}-${pad(d)}`;

/** First date on or after `from` that falls on `weekday` (e.g. 'Saturday'), as { y, m, d } in UTC. */
export function firstWeekdayOnOrAfter(from, weekday) {
  const { y, m, d } = dayParts(from);
  const start = new Date(Date.UTC(y, m, d));
  const shift = (JS_WEEKDAY[weekday] - start.getUTCDay() + 7) % 7;
  start.setUTCDate(start.getUTCDate() + shift);
  return dayParts(start);
}

/** RRULE UNTIL must be UTC when the start has a timezone. End of teachingEnd's day is safe: no class starts after 22:00. */
export function untilStamp(teachingEnd) {
  const { y, m, d } = dayParts(teachingEnd);
  return `${y}${pad(m + 1)}${pad(d)}T235959Z`;
}

const sameId = (a, b) => a && b && String(a) === String(b);

/**
 * Flat list of the student's weekly sessions, sorted by day then time:
 * [{ courseCode, courseName, slotType, groupNumber, day, startTime, endTime, room, instructor }]
 */
export function scheduleSessions(schedule) {
  const sessions = [];
  for (const entry of schedule?.entries ?? []) {
    const offering = entry.offering;
    if (!offering?.groups) continue;
    const instructor = (offering.instructors ?? []).filter(Boolean).join(', ') || null;
    const assigned = [
      ['lecture', entry.lectureGroup],
      ['tutorial', entry.tutorialGroup],
      ['lab', entry.labGroup],
    ];
    for (const [slotType, groupId] of assigned) {
      if (!groupId) continue;
      const group = offering.groups.find((g) => sameId(g._id, groupId));
      if (!group) continue;
      for (const s of group.sessions ?? []) {
        sessions.push({
          courseCode: offering.course?.code ?? 'Course',
          courseName: offering.course?.name ?? '',
          slotType: group.type || slotType,
          groupNumber: group.groupNumber,
          day: s.day,
          startTime: s.startTime,
          endTime: s.endTime,
          room: s.room,
          instructor,
        });
      }
    }
  }
  return sessions.sort((a, b) => DAY_ORDER[a.day] - DAY_ORDER[b.day] || a.startTime.localeCompare(b.startTime));
}

/** Google Calendar API event bodies for every session (skips sessions whose weekday never falls in the teaching period). */
export function buildCalendarEvents(schedule, { timeZone = UNIVERSITY_TIMEZONE } = {}) {
  const term = schedule?.term;
  if (!term?.teachingStart || !term?.teachingEnd) throw new Error('The schedule term has no teaching period');
  const lastDay = isoDay(dayParts(term.teachingEnd));
  const termName = term.name ?? `${term.season} ${term.academicYear}`;
  const until = untilStamp(term.teachingEnd);

  return scheduleSessions(schedule)
    .map((s) => {
      const first = isoDay(firstWeekdayOnOrAfter(term.teachingStart, s.day));
      if (first > lastDay) return null;
      const slot = SLOT_LABELS[s.slotType] ?? s.slotType;
      const description = [
        `Course: ${s.courseCode}${s.courseName ? ` ${s.courseName}` : ''}`,
        `Slot type: ${slot}${s.groupNumber ? ` (group ${s.groupNumber})` : ''}`,
        `Time: every ${s.day}, ${s.startTime} to ${s.endTime} (Cairo time)`,
        `Room: ${s.room}`,
        s.instructor && `Instructor: ${s.instructor}`,
        `Term: ${termName}`,
        '',
        'Synced from GUC Scheduling. Changes made here are replaced the next time you sync.',
      ]
        .filter((line) => line !== null && line !== undefined && line !== false)
        .join('\n');

      return {
        summary: `${s.courseCode} ${slot}${s.courseName ? ` · ${s.courseName}` : ''}`,
        location: s.room,
        description,
        start: { dateTime: `${first}T${s.startTime}:00`, timeZone },
        end: { dateTime: `${first}T${s.endTime}:00`, timeZone },
        recurrence: [`RRULE:FREQ=WEEKLY;UNTIL=${until}`],
        reminders: { useDefault: true },
        extendedProperties: {
          private: { gucScheduling: '1', courseCode: s.courseCode, slotType: s.slotType, scheduleId: String(schedule._id ?? '') },
        },
      };
    })
    .filter(Boolean);
}
