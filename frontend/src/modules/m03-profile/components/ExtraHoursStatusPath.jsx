import { useEffect, useState } from 'react';
import api, { errorMessage } from '../../../api/client';
import { toneForStatus } from '../../../config/statusTones';
import { ROLE_LABELS } from '../labels';

const shortDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '');

/**
 * Req 95: the status and decision history of one extra-hours request, as ONE line:
 * "Approved 19 Feb → Paid 21 Feb → Refunded 26 Feb" (each status in its colour), then the latest note written by
 * staff (the Coordinator's decision note, a refund or cancellation reason), if any. No per-event actor / time list.
 * Same data as ExtraHoursHistoryDrawer: GET /profile/extra-hours-requests/:id/history.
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
  if (events.length === 0) return null;

  const noted = [...events].reverse().find((e) => e.note && e.by && e.by.role !== 'student');

  return (
    <div className="m03-x-path">
      <p className="m03-x-path__line">
        {events.map((e, i) => (
          <span key={`${e.at}-${e.label}-${e.reference ?? ''}`} className="m03-x-path__step">
            {i > 0 && (
              <span className="m03-x-path__arrow" aria-hidden="true">
                →
              </span>
            )}
            <span className={`m03-x-status is-${toneForStatus(e.label)}`}>{e.label}</span> <span className="m03-x-path__date">{shortDate(e.at)}</span>
          </span>
        ))}
      </p>
      {noted && (
        <p className="m03-x-path__note">
          <span className="m03-x-path__who">{ROLE_LABELS[noted.by.role] ?? 'Staff'}:</span> {noted.note}
        </p>
      )}
    </div>
  );
}
