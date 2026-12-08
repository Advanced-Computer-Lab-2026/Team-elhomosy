import { Link } from 'react-router-dom';
import { Badge } from '../../../components/ui';
import { formatDate } from '../../../utils/format';

/**
 * Module 11, "meeting started": the two lists side by side in one bordered box.
 *   CAN ADD · ON THE PLAN, NO CLASH   the brief's courses that fit; "+ Add" puts one on the timeline ("✓ Added" takes it back);
 *                                     one that would pass maxHours (the most with extra hours) shows "Too many hours"
 *   REMOVAL REQUESTS                  this term's requests with their status, then each mandatory course that could be
 *                                     removed, with "Request removal"
 * Every small action is a pill the same size as the status tags.
 */
const REMOVAL_TONE = { Pending: 'warning', Approved: 'success', Rejected: 'neutral' };

function removalLine(r) {
  if (r.status === 'Approved') return `Out of the term since ${formatDate(r.decidedAt ?? r.requestedAt).replace(/ \d{4}$/, '')}`;
  if (r.status === 'Rejected') return 'Rejected: the course stays in the term';
  return 'Still in the term until the Coordinator decides';
}

export default function PlanLists({ canAdd, picked, onToggle, removals, removable, requestedNow, onRequest, readOnly, requestsLink, hours = 0, maxHours = Infinity }) {
  return (
    <div className="pl-lists">
      <section className="pl-list" aria-labelledby="pl-can-add">
        <h3 id="pl-can-add" className="pl-label">Can add · on the plan, no clash</h3>
        {canAdd.length === 0 ? (
          <p className="pl-none">Nothing else fits this term.</p>
        ) : (
          <ul>
            {canAdd.map((c) => {
              const on = picked.includes(c.code);
              // would push the plan past the most this student may have, even with extra hours (req 83)
              const tooMany = !on && hours + c.hours > maxHours;
              return (
                <li key={c.code} className="pl-item">
                  <div className="pl-item__text">
                    <div>
                      <strong>{c.code}</strong> · {c.hours} h
                    </div>
                    <div className="pl-item__line">{tooMany ? `Over the ${maxHours} h maximum, even with extra hours` : c.why}</div>
                  </div>
                  {!readOnly && tooMany && (
                    <button type="button" className="pl-pill" disabled>
                      Too many hours
                    </button>
                  )}
                  {!readOnly && !tooMany && (
                    <button type="button" className={on ? 'pl-pill is-on' : 'pl-pill'} aria-pressed={on} aria-label={on ? `Take ${c.code} out of the plan` : `Add ${c.code} to the plan`} onClick={() => onToggle(c.code)}>
                      {on ? '✓ Added' : '+ Add'}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="pl-list" aria-labelledby="pl-removals">
        <div className="pl-listhead">
          <h3 id="pl-removals" className="pl-label">Removal requests</h3>
          {requestsLink && (
            <Link to={requestsLink} className="pl-seeall">
              See requests →
            </Link>
          )}
        </div>
        {removals.length === 0 && removable.length === 0 ? (
          <p className="pl-none">No mandatory course to remove.</p>
        ) : (
          <ul>
            {removals.map((r) => (
              <li key={`${r.code}-${r.requestedAt}`} className="pl-item">
                <div className="pl-item__text">
                  <div>
                    <strong>{r.code}</strong>
                  </div>
                  <div className="pl-item__line">{removalLine(r)}</div>
                </div>
                {r.status === 'Pending' && requestedNow.includes(r.code) ? (
                  <Badge tone="warning">Requested now</Badge>
                ) : (
                  <Badge tone={REMOVAL_TONE[r.status] ?? 'neutral'}>{r.status}</Badge>
                )}
              </li>
            ))}
            {removable.map((c) => (
              <li key={c.code} className="pl-item">
                <div className="pl-item__text">
                  <div>
                    <strong>{c.code}</strong>
                    {c.hours != null && ` · ${c.hours} h`}
                  </div>
                  <div className="pl-item__line">{c.line}</div>
                </div>
                {!readOnly && (
                  <button type="button" className="pl-pill pl-pill--danger" onClick={() => onRequest(c)}>
                    Request removal
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
