import { useEffect, useState } from 'react';
import api, { errorMessage } from '../../../api/client';
import { toneForStatus } from '../../../config/statusTones';
import { ROLE_LABELS } from '../labels';

const longDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' , timeZone: 'Africa/Cairo' }) : '');
const STAFF = ['coordinator', 'advisor'];
const BAD = ['Failed', 'Rejected'];

/**
 * The note shown under a step, or null:
 * a Coordinator's or Advisor's note ("Coordinator: …"), or the gateway's reason on a Failed step (no author).
 * The student's own notes and a note that only repeats the step ("Approved.") are left out.
 */
function noteOf(e) {
  const note = (e.note ?? '').trim();
  if (!note || note.replace(/\.$/, '') === e.label) return null;
  if (e.by && STAFF.includes(e.by.role)) return { who: ROLE_LABELS[e.by.role] ?? 'Staff', note };
  if (!e.by && e.label === 'Failed') return { who: null, note };
  return null;
}

/**
 * Req 95: the status and decision history of one extra hours request, as a vertical timeline, one step per line:
 * a dot, the status, the date (muted, on the right), and the step's staff note as a muted indented line under it.
 * Only the last (current) step keeps its status colour; earlier steps are grey, except Failed / Rejected in red.
 * Same data as ExtraHoursHistoryDrawer: GET /profile/extra-hours-requests/:id/history (oldest first).
 *   <ExtraHoursStatusPath requestId={id} />
 */
export default function ExtraHoursStatusPath({ requestId }) {
  const [events, setEvents] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    setEvents(null);
    setError('');
    api
      .get(`/profile/extra-hours-requests/${requestId}/history`)
      .then(({ data }) => alive && setEvents(data.events ?? []))
      .catch((err) => alive && setError(errorMessage(err)));
    return () => {
      alive = false;
    };
  }, [requestId]);

  if (error) return <p className="m03-x-muted is-danger">Could not load the history: {error}</p>;
  if (!events) return <p className="m03-x-muted">Loading the history…</p>;
  if (events.length === 0) return <p className="m03-x-muted">No history yet.</p>;

  return (
    <ol className="m03-x-path" aria-label="Status history">
      {events.map((e, i) => {
        const current = i === events.length - 1;
        const tone = current ? toneForStatus(e.label) : BAD.includes(e.label) ? 'danger' : null;
        const n = noteOf(e);
        return (
          <li
            key={`${e.at}-${e.label}-${e.reference ?? ''}`}
            className={`m03-x-path__item${current ? ' is-current' : ''}${tone ? ` is-${tone}` : ''}`}
            aria-current={current ? 'step' : undefined}
          >
            <span className="m03-x-path__dot" aria-hidden="true" />
            <span className="m03-x-path__label">{e.label}</span>
            <span className="m03-x-path__date">{longDate(e.at)}</span>
            {n && (
              <p className="m03-x-path__note">
                {n.who && <span className="m03-x-path__who">{n.who}:</span>} {n.note}
              </p>
            )}
          </li>
        );
      })}
    </ol>
  );
}
