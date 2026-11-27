import { useAuth } from '../../../context/AuthContext';
import '../assign-advisor.css';

/**
 * Req 14: an advising student's advisor history as a short timeline (newest first, the current one highlighted).
 * Used inside Assign / Reassign advisor (Coordinator) and in the read-only "Advisor history" pop-up (Advisor).
 * history = [{ _id, createdAt, action: assigned | reassigned | unassigned, advisor, previousAdvisor, reason, performedBy }]
 */
const ACTION_WORD = { assigned: 'Assigned to', reassigned: 'Reassigned to', unassigned: 'Unassigned from' };
const shortDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' , timeZone: 'Africa/Cairo' }) : '');

export default function AdvisorHistoryTimeline({ history = [], label = 'Advisor history', empty = null }) {
  const { user } = useAuth();
  if (!history.length) return empty;
  return (
    <div className="m05-ahist">
      {label && <span className="m05-ahist__label">{label}</span>}
      <ol className="m05-ahist__list">
        {history.map((h) => (
          <li key={h._id ?? `${h.createdAt}-${h.action}`}>
            <span className="m05-ahist__dot" aria-hidden="true" />
            <span className="m05-ahist__text">
              <b>
                {ACTION_WORD[h.action] ?? h.action} {(h.action === 'unassigned' ? h.previousAdvisor : h.advisor)?.fullName ?? '—'}
              </b>
              <span>
                {shortDate(h.createdAt)}
                {h.performedBy?.fullName ? ` · by ${String(h.performedBy._id) === String(user?._id) ? 'you' : h.performedBy.fullName}` : ''}
                {h.action === 'reassigned' && h.previousAdvisor?.fullName ? ` · was ${h.previousAdvisor.fullName}` : ''}
              </span>
              {h.reason && <span className="m05-ahist__reason">"{h.reason}"</span>}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
