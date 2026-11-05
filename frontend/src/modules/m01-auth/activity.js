/** Stored action -> label. 'Processed' and 'Reopened' already have colours in config/statusTones.js. */
export const ACTION_LABELS = { processed: 'Processed', reopened: 'Reopened' };

/** Database role -> label shown in the history. */
export const ROLE_LABELS = { student: 'Student', advisor: 'Advisor', coordinator: 'Coordinator', admin: 'Administrator' };

/** "4 Nov 2026, 14:05" ("—" when empty). */
export function formatDateTime(value) {
  if (!value) return '—';
  return new Date(value).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** The URL keeps plain dates (YYYY-MM-DD); the API gets the start / end of those LOCAL days, so "to" is inclusive. */
export function withDayBounds(queryString) {
  const p = new URLSearchParams(queryString);
  const from = p.get('from');
  const to = p.get('to');
  if (from) p.set('from', new Date(`${from}T00:00:00`).toISOString());
  if (to) p.set('to', new Date(`${to}T23:59:59.999`).toISOString());
  return p.toString();
}
