import { GUC_SLOTS } from '../../constants/enums';

/**
 * MODULE 7: one way to describe when and where a group meets, used on every Module 7 screen.
 *   sessionRows(group.sessions)  ->  [{ days: 'Tue & Wed', slot: 3, time: '11:45–13:15', room: 'H1' }]
 *   whenShort(group.sessions)    ->  'Tue & Wed, Slot 3'
 * Sessions at the same time in the same room are said once ("Tue & Wed"), so a group reads in one line.
 */

export const TYPE_LABEL = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };
export const TYPE_SHORT = { lecture: 'Lec', tutorial: 'Tut', lab: 'Lab' };
export const shortDay = (day) => day.slice(0, 3);

/** The GUC slot number (1-5) for a standard time, or null. */
export function slotOf({ startTime, endTime }) {
  return GUC_SLOTS.find((s) => s.start === startTime && s.end === endTime)?.slot ?? null;
}

export function sessionRows(sessions = []) {
  const rows = new Map();
  for (const s of sessions) {
    const key = `${s.startTime}|${s.endTime}|${s.room}`;
    if (!rows.has(key)) rows.set(key, { days: [], slot: slotOf(s), time: `${s.startTime}–${s.endTime}`, room: s.room });
    rows.get(key).days.push(shortDay(s.day));
  }
  return [...rows.values()].map((r) => ({ ...r, days: r.days.join(' & ') }));
}

export function whenShort(sessions = []) {
  return sessionRows(sessions)
    .map((r) => `${r.days}, ${r.slot ? `Slot ${r.slot}` : r.time}`)
    .join(' · ');
}