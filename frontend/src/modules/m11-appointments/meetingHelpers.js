import { useEffect, useState } from 'react';
import { cairoDay, daysBetween } from './meetingFormat';

/**
 * Module 11, advisor redesign: small helpers shared by the week calendar, the meeting page and "meeting started".
 * Names: the pages use the student's first name ("Mostafa's note"), never a guessed pronoun.
 */

/** The current time, refreshed every `ms` (a live timer, a status tag that moves on). */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

export const firstNameOf = (fullName = '') => fullName.split(' ')[0] || fullName;
/** "Mostafa's" / "Youssef's" ("James'" for a name ending in s) */
export const possessive = (name) => (name.endsWith('s') ? `${name}'` : `${name}'s`);

/** The status tag of a meeting: "Booked · tomorrow", "In meeting", "Met", "Missed". */
export function meetingStatusTag(meeting, now = Date.now()) {
  if (meeting.status === 'met') return { label: 'Met', tone: 'success' };
  if (meeting.status === 'missed') return { label: 'Missed', tone: 'neutral' };
  if (meeting.startedAt) return { label: 'In meeting', tone: 'success' };
  if (new Date(meeting.end).getTime() <= now) return { label: 'Booked · not closed', tone: 'warning' };
  if (new Date(meeting.start).getTime() <= now) return { label: 'Booked · now', tone: 'info' };
  const days = daysBetween(cairoDay(now), cairoDay(meeting.start));
  const when = days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`;
  return { label: `Booked · ${when}`, tone: 'info' };
}

/** "07:42" since `from` (or "1:07:42" past an hour). */
export function elapsed(from, now) {
  const total = Math.max(0, Math.floor((now - new Date(from).getTime()) / 1000));
  const h = Math.floor(total / 3600);
  const m = String(Math.floor((total % 3600) / 60)).padStart(2, '0');
  const s = String(total % 60).padStart(2, '0');
  return h ? `${h}:${m}:${s}` : `${m}:${s}`;
}
