import { GUC_SLOTS } from '../../constants/enums';

/** Small helpers shared by the Module 8 pages (templates, swap groups). */

export const TYPE_SHORT = { lecture: 'LEC', tutorial: 'TUT', lab: 'LAB' };
export const TYPE_LABEL = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };
export const GROUP_FIELDS = [
  ['lecture', 'lectureGroup'],
  ['tutorial', 'tutorialGroup'],
  ['lab', 'labGroup'],
];

/** "7CS3": the same label the backend generates. */
export const studyGroupLabel = ({ semester, major, groupNumber }) =>
  semester && major && groupNumber ? `${semester}${major}${groupNumber}` : '—';

export const shortDay = (day) => day.slice(0, 3);

/** "Mon 10:00–11:30 · C7.203" for every session of a group. */
export const sessionsText = (group) =>
  group.sessions.map((s) => `${shortDay(s.day)} ${s.startTime}–${s.endTime} · ${s.room}`).join(', ');

/** Index (0-4) of the GUC slot a session sits in, or -1 when its time matches none. */
export const slotIndexOf = (session) =>
  GUC_SLOTS.findIndex((s) => session.startTime < s.end && s.start < session.endTime);

/**
 * Flatten course rows into calendar sessions: [{ day, startTime, endTime, room, code, name, type, color }].
 * rows: [{ course: { code, name }, lectureGroup, tutorialGroup, labGroup }] where each group is a full group object (or null).
 */
export function toCalendarSessions(rows) {
  return rows.flatMap((row, i) =>
    GROUP_FIELDS.flatMap(([, field]) => {
      const group = row[field];
      if (!group) return [];
      return group.sessions.map((s) => ({ ...s, code: row.course.code, name: row.course.name, type: group.type, color: i % 5 }));
    })
  );
}

export const overlaps = (a, b) => a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;

/** Why a group can't be taken: "Clashes with CSEN 703 LEC on Thursday 11:45", or '' when it fits. */
export function clashReason(group, takenSessions) {
  for (const s of group.sessions) {
    const hit = takenSessions.find((t) => overlaps(s, t));
    if (hit) return `Clashes with ${hit.code} ${TYPE_SHORT[hit.type]} on ${hit.day} ${hit.startTime}`;
  }
  return '';
}

/** Human-readable clashes between the sessions, e.g. "CSEN 701 TUT and CSEN 703 LEC on Monday 10:00". Same rule as the backend. */
export function findClashes(sessions) {
  const out = [];
  for (let i = 0; i < sessions.length; i++) {
    for (let j = i + 1; j < sessions.length; j++) {
      const a = sessions[i];
      const b = sessions[j];
      if (overlaps(a, b)) out.push(`${a.code} ${TYPE_SHORT[a.type]} and ${b.code} ${TYPE_SHORT[b.type]} on ${a.day} ${a.startTime}`);
    }
  }
  return out;
}
