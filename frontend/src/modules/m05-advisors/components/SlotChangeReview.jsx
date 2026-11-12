import { useCallback, useEffect, useState } from 'react';
import { Card, CardHeader, Alert, Spinner, Button, EmptyState, Icon, Modal, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import WeekGrid from '../../m08-templates/components/WeekGrid';
import { fetchSlotChangeAlternatives, decideSlotChange } from '../api';
import { slotTypeLabel } from '../utils';

const NOTE_MAX = 500;

/** The student's week for the preview: their other classes, plus `slot` (the chosen new group, or the current one). */
function previewSessions(data, slot, isNew) {
  const codes = [...new Set([...data.weekSessions.map((s) => s.code), data.course.code])];
  const color = (code) => codes.indexOf(code) % 5;
  // the preview is narrow, so the type goes into the second line ("Lecture · Embedded System…") instead of a tag
  const label = (type, name) => `${slotTypeLabel(type)} · ${name}`;
  const week = data.weekSessions.map((s) => ({ ...s, name: label(s.type, s.name), color: color(s.code) }));
  if (!slot) return week;
  const moved = slot.sessions.map((s) => ({
    ...s,
    code: data.course.code,
    name: label(data.slotType, data.course.name),
    type: data.slotType,
    color: color(data.course.code),
    // the proposed new group is drawn dashed, so it stands out from the classes that stay
    ...(isNew && { variant: 'option', groupNumber: slot.groupNumber }),
  }));
  return [...week, ...moved];
}

/**
 * MODULE 5, reqs 47 and 48, shown on a PENDING request's details page.
 *  - 47: every other group of the same course and type, with its days, times, rooms, remaining seats and any
 *        timetable clash with the student's other classes. Full or clashing groups are listed but can't be chosen.
 *        A week preview shows the student's timetable with the chosen group in place of the current one.
 *  - 48: approve (moves the seat and updates the schedule in one step on the server) or reject, with an optional
 *        response note. Both ask for confirmation. `onDecided(request)` gets the updated request.
 */
export default function SlotChangeReview({ request, onDecided }) {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [note, setNote] = useState('');
  const [confirm, setConfirm] = useState(null); // 'approve' | 'reject'
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    setLoadError('');
    return fetchSlotChangeAlternatives(request._id)
      .then((res) => {
        setData(res);
        // keep the selection only while that group can still be chosen
        setSelectedId((id) => (res.alternatives.some((g) => g._id === id && g.canChoose) ? id : null));
      })
      .catch((err) => setLoadError(errorMessage(err)));
  }, [request._id]);

  useEffect(() => {
    load();
  }, [load]);

  const type = slotTypeLabel(request.slotType).toLowerCase();
  const selected = data?.alternatives.find((g) => g._id === selectedId) ?? null;
  const current = data?.current;

  const decide = async () => {
    setSaving(true);
    setError('');
    try {
      const { request: updated } = await decideSlotChange(request._id, {
        decision: confirm,
        replacementGroupId: confirm === 'approve' ? selectedId : undefined,
        responseNote: note.trim(),
      });
      toast(confirm === 'approve' ? `Approved: ${request.course.code} ${type} moved to group ${selected.groupNumber}.` : 'Request rejected.');
      setConfirm(null);
      onDecided(updated);
    } catch (err) {
      setError(errorMessage(err));
      setConfirm(null);
      load(); // seats or the schedule may have changed meanwhile
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="m05-review">
      <CardHeader title="Review this request" icon="checkCircle" />

      {loadError && <Alert tone="danger" title="Could not load the alternatives">{loadError}</Alert>}
      {!loadError && !data && <Spinner />}

      {data && (
        <div className="ot-col" style={{ gap: 'var(--space-4)' }}>
          <div className="m05-review__body">
            {/* req 47: alternatives */}
            <section className="ot-col" style={{ gap: 'var(--space-2)' }} aria-labelledby="m05-alt-title">
              <span id="m05-alt-title" className="m05-scr-slot__label">
                Choose the new {type} group
              </span>
              {data.alternatives.length === 0 ? (
                <div className="m05-review__empty">
                  <EmptyState icon="swap" title={`No other ${type} groups`} description={`${request.course.code} has only this ${type} group, so the request can only be rejected.`} />
                </div>
              ) : (
                <div className="m05-alts" role="radiogroup" aria-labelledby="m05-alt-title">
                  {data.alternatives.map((g) => {
                    const on = g._id === selectedId;
                    const seatsLeftPct = Math.min(100, Math.round((g.assignedCount / g.maxCapacity) * 100));
                    return (
                      <button
                        key={g._id}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        disabled={!g.canChoose}
                        className={`m05-alt${on ? ' is-on' : ''}${g.canChoose ? '' : ' is-blocked'}`}
                        onClick={() => setSelectedId(g._id)}
                      >
                        {/* one compact row: radio · group · when and where · seats */}
                        <span className="m05-alt__top">
                          <span className="m05-alt__radio" aria-hidden="true" />
                          <span className="m05-alt__title">
                            {slotTypeLabel(g.type)} {g.groupNumber}
                          </span>
                          <span className="m05-alt__when">
                            {g.sessions.map((s) => (
                              <span key={`${s.day}-${s.startTime}`} className="m05-scr-slot__session">
                                <span className="m05-scr-slot__day">{s.day.slice(0, 3)}</span>
                                {s.startTime} – {s.endTime}
                                <span className="ot-muted m05-alt__room">
                                  <Icon name="pin" size={12} /> {s.room}
                                </span>
                              </span>
                            ))}
                          </span>
                          <span className={`m05-alt__seats${g.full ? ' is-full' : ''}`}>{g.full ? 'Full' : `${g.remainingSeats} left`}</span>
                        </span>
                        <span className="m05-alt__capacity">
                          <span className="m05-alt__bar" aria-hidden="true">
                            <span style={{ width: `${seatsLeftPct}%` }} />
                          </span>
                          <span className="m05-alt__meta">
                            {g.assignedCount}/{g.maxCapacity} seats taken
                          </span>
                        </span>
                        {g.clashes.map((c) => (
                          <span key={c} className="m05-alt__clash">
                            <Icon name="alert" size={13} /> {c}
                          </span>
                        ))}
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* week preview: the student's classes with the chosen group (or the current one) */}
            <section className="ot-col m05-review__preview" style={{ gap: 'var(--space-2)', minWidth: 0 }}>
              <span className="m05-scr-slot__label">
                {selected ? `Week with ${type} ${selected.groupNumber}` : `Current week (${type} ${current?.groupNumber ?? '—'})`}
              </span>
              <WeekGrid sessions={previewSessions(data, selected ?? current, Boolean(selected))} compact rowHeight={40} />
              <span className="ot-muted m05-review__legend">
                {selected ? `The dashed block is the new ${type}; everything else stays as it is.` : 'Choose a group on the left to preview the change.'}
              </span>
            </section>
          </div>

          {/* req 48: decision */}
          <div className="m05-review__decide">
            <div className="ot-field m05-review__note">
              <label htmlFor="m05-response-note">Response to the student (optional)</label>
              <textarea
                id="m05-response-note"
                className="m05-textarea"
                rows={2}
                maxLength={NOTE_MAX}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={selected ? `e.g. Moved you to ${type} ${selected.groupNumber}, which fits your other classes.` : 'e.g. Every other group clashes with your other courses.'}
              />
              <span className="m05-review__count">
                {note.length}/{NOTE_MAX}
              </span>
            </div>
            <div className="m05-review__actions">
              <Button variant="secondary" icon="x" onClick={() => setConfirm('reject')}>
                Reject
              </Button>
              <Button variant="primary" icon="check" disabled={!selected} onClick={() => setConfirm('approve')}>
                {selected ? `Approve ${type} ${selected.groupNumber}` : 'Approve'}
              </Button>
            </div>
          </div>
          {error && <Alert tone="danger" title="Not saved">{error}</Alert>}
        </div>
      )}

      {/* confirmation: says exactly what will happen, so nothing is approved or rejected by accident */}
      <Modal
        open={Boolean(confirm)}
        onClose={() => !saving && setConfirm(null)}
        icon={confirm === 'approve' ? 'swap' : 'x'}
        title={confirm === 'approve' ? 'Approve this change?' : 'Reject this request?'}
        width={460}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(null)} disabled={saving}>
              Cancel
            </Button>
            <Button variant={confirm === 'approve' ? 'primary' : 'danger'} icon={confirm === 'approve' ? 'check' : 'x'} loading={saving} onClick={decide}>
              {confirm === 'approve' ? 'Approve' : 'Reject'}
            </Button>
          </>
        }
      >
        <div className="m05-confirm">
          {confirm === 'approve' && selected ? (
            <>
              <p>
                {request.student?.fullName ?? 'The student'}'s {request.course.code} {type} moves to group {selected.groupNumber}. Their seat moves with it,
                and the schedule stays in review until it is processed.
              </p>
              <div className="m05-confirm__change">
                <span>{slotTypeLabel(request.slotType)} {current?.groupNumber}</span>
                <Icon name="arrowRight" size={16} />
                <strong>
                  {slotTypeLabel(request.slotType)} {selected.groupNumber}
                </strong>
              </div>
            </>
          ) : (
            <p>
              {request.student?.fullName ?? 'The student'} keeps {request.course.code} {type} {current?.groupNumber ?? ''}.
            </p>
          )}
          <p className="ot-muted">The student is notified{note.trim() ? ' with your response' : ''}.</p>
        </div>
      </Modal>
    </Card>
  );
}
