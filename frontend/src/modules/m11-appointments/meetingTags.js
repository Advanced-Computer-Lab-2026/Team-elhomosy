/** The small tag on a meeting: "In 15 min" · "Note missing" · "Met" · "Missed" (null: nothing to say). */
export function meetingTag(meeting, now = Date.now()) {
  if (meeting.status === 'missed') return { label: 'Missed', tone: 'neutral' };
  if (meeting.status === 'met') return meeting.hasNote ? { label: 'Met', tone: 'success' } : { label: 'Note missing', tone: 'warning' };
  const minutes = Math.round((new Date(meeting.start).getTime() - now) / 60000);
  if (new Date(meeting.end).getTime() <= now) return { label: 'Note missing', tone: 'warning' };
  if (minutes <= 0) return { label: 'Now', tone: 'info' };
  if (minutes <= 60) return { label: `In ${minutes} min`, tone: 'info' };
  return null;
}
