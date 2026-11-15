import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Badge,
  Button,
  DecisionBar,
  DecisionConfirm,
  EmptyState,
  Icon,
  KeyValue,
  OptionCards,
  Quote,
  StatusBadge,
  TriageDetail,
  TriageMessage,
  TriageSection,
  useToast,
} from '../../../components/ui';
import { useAuth } from '../../../context/AuthContext';
import { errorMessage } from '../../../api/client';
import WeekGrid from '../../m08-templates/components/WeekGrid';
import { decideSlotChange, fetchSlotChangeAlternatives, fetchSlotChangeRequest } from '../api';
import { formatDateTime, majorLabel, slotStatusLabel, slotTypeLabel } from '../utils';

const NOTE_MAX = 500;

/** "Sun 11:45 – 13:15 · C7.203" for each session of a group. */
const sessionLines = (group) => (group?.sessions ?? []).map((s) => `${s.day.slice(0, 3)} ${s.startTime} – ${s.endTime} · ${s.room}`);

/** The student's week: their other classes plus `slot` (the chosen new group dashed, or the current one). */
function previewSessions(data, slot, isNew) {
  const codes = [...new Set([...data.weekSessions.map((s) => s.code), data.course.code])];
  const color = (code) => codes.indexOf(code) % 5;
  const week = data.weekSessions.map((s) => ({ ...s, color: color(s.code) }));
  if (!slot) return week;
  const moved = slot.sessions.map((s) => ({
    ...s,
    code: data.course.code,
    name: data.course.name,
    type: data.slotType,
    color: color(data.course.code),
    ...(isNew && { variant: 'option', groupNumber: slot.groupNumber }),
  }));
  return [...week, ...moved];
}

/**
 * MODULE 5, reqs 46-48: one slot-change request in the triage view.
 *  - 46: what the student asked to change, their note, the student and the outcome
 *  - 47: the current group and every other group of the same course and type as cards (seats, clash, full),
 *        with the student's week showing the chosen group dashed
 *  - 48: approve (moves the seat) or reject, with an optional reply. `onDecided()` moves on to the next request.
 */
export default function SlotChangeTriage({ id, onDecided }) {
  const { user } = useAuth();
  const toast = useToast();
  const isCoordinator = user?.role === 'coordinator';
  const [request, setRequest] = useState(null);
  const [error, setError] = useState('');
  const [alts, setAlts] = useState(null);
  const [altsError, setAltsError] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [note, setNote] = useState('');
  const [confirm, setConfirm] = useState(null); // 'approve' | 'reject'
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  const loadAlts = useCallback((requestId) => {
    setAltsError('');
    return fetchSlotChangeAlternatives(requestId)
      .then((res) => {
        setAlts(res);
        setSelectedId((sel) => (res.alternatives.some((g) => g._id === sel && g.canChoose) ? sel : null));
      })
      .catch((err) => setAltsError(errorMessage(err)));
  }, []);

  useEffect(() => {
    let alive = true;
    setRequest(null);
    setError('');
    setAlts(null);
    setSelectedId(null);
    setNote('');
    setSaveError('');
    fetchSlotChangeRequest(id)
      .then(({ request: r }) => {
        if (!alive) return;
        setRequest(r);
        if (r.status === 'pending') loadAlts(r._id);
      })
      .catch((err) => alive && setError(errorMessage(err)));
    return () => {
      alive = false;
    };
  }, [id, loadAlts]);

  if (error || !request) return <TriageMessage error={error} />;

  const r = request;
  const s = r.student;
  const type = slotTypeLabel(r.slotType);
  const typeLower = type.toLowerCase();
  const pending = r.status === 'pending';
  const approved = r.status === 'approved';
  const selected = alts?.alternatives.find((g) => g._id === selectedId) ?? null;
  const current = alts?.current ?? r.currentGroup;
  const studentLink = s ? (isCoordinator ? `/students/${s._id}` : `/advising-students/${s._id}`) : null;
  const firstName = s?.fullName?.split(' ')[0] ?? 'the student';

  const decide = async () => {
    setSaving(true);
    setSaveError('');
    try {
      await decideSlotChange(r._id, {
        decision: confirm,
        replacementGroupId: confirm === 'approve' ? selectedId : undefined,
        responseNote: note.trim(),
      });
      toast(confirm === 'approve' ? `Approved: ${r.course.code} ${typeLower} moved to group ${selected.groupNumber}.` : 'Request rejected.');
      setConfirm(null);
      onDecided?.();
    } catch (err) {
      setSaveError(errorMessage(err));
      setConfirm(null);
      loadAlts(r._id); // seats or the schedule may have changed meanwhile
    } finally {
      setSaving(false);
    }
  };

  // The cards: the current group first, then every alternative (full or clashing ones can't be chosen).
  const options = alts
    ? [
        {
          id: 'current',
          current: true,
          title: `${type} ${current?.groupNumber ?? ''}`,
          lines: sessionLines(current),
          seats: current?.maxCapacity ? { taken: current.assignedCount, max: current.maxCapacity } : null,
          note: current?.maxCapacity ? `${current.assignedCount} of ${current.maxCapacity} seats` : null,
        },
        ...alts.alternatives.map((g) => ({
          id: g._id,
          title: `${slotTypeLabel(g.type)} ${g.groupNumber}`,
          lines: sessionLines(g),
          seats: { taken: g.assignedCount, max: g.maxCapacity },
          disabled: !g.canChoose,
          tone: g.canChoose ? 'ok' : 'bad',
          note: g.full ? `Full, ${g.assignedCount} of ${g.maxCapacity}` : g.clashes.length ? `Clashes with ${g.clashes.join(', ')}` : `${g.remainingSeats} seats left · no clash`,
        })),
      ]
    : [];

  const decision = pending && (
    <DecisionBar
      note={note}
      onNote={setNote}
      maxLength={NOTE_MAX}
      placeholder={`Reply to ${firstName} (optional)`}
      error={saveError}
    >
      <Button onClick={() => setConfirm('reject')}>Reject</Button>
      <Button variant="primary" disabled={!selected} data-triage-approve onClick={() => setConfirm('approve')}>
        {selected ? `Approve ${typeLower} ${selected.groupNumber}` : `Choose a ${typeLower} to approve`}
      </Button>
    </DecisionBar>
  );

  return (
    <>
      <TriageDetail
        crumb={`Slot changes / ${s?.fullName ?? 'Request'}`}
        title={`${r.course?.code ?? ''} ${typeLower} change`}
        subtitle={[r.course?.name, r.term?.name].filter(Boolean).join(' · ')}
        status={<StatusBadge status={slotStatusLabel(r.status)} />}
        decision={decision}
      >
        <Quote label="Student's note" text={r.note} emptyText="The student did not add a note." />

        {pending ? (
          <>
            <TriageSection title={`Choose the new ${typeLower}`}>
              {altsError && <p className="ot-tri-text" style={{ color: 'var(--danger)' }}>{altsError}</p>}
              {!alts && !altsError && <span className="ot-muted">Loading the other groups…</span>}
              {alts && alts.alternatives.length === 0 ? (
                <EmptyState icon="swap" title={`No other ${typeLower} groups`} description={`${r.course.code} has only this ${typeLower} group, so the request can only be rejected.`} />
              ) : (
                alts && <OptionCards label={`New ${typeLower} group`} options={options} value={selectedId} onChange={setSelectedId} />
              )}
            </TriageSection>

            {alts && (
              <TriageSection title={selected ? `Week with ${typeLower} ${selected.groupNumber}` : `Current week (${typeLower} ${current?.groupNumber ?? '—'})`}>
                <div style={{ overflowX: 'auto' }}>
                  <WeekGrid sessions={previewSessions(alts, selected ?? current, Boolean(selected))} compact rowHeight={38} />
                </div>
                <span className="ot-muted" style={{ fontSize: 13 }}>
                  {selected ? `The dashed block is the new ${typeLower}; everything else stays as it is.` : 'Choose a group above to preview the change.'}
                </span>
              </TriageSection>
            )}
          </>
        ) : (
          <TriageSection title={approved ? 'Change made' : `Requested ${typeLower}`}>
            <OptionCards
              label="Groups"
              value={approved ? 'new' : null}
              onChange={() => {}}
              options={[
                { id: 'old', current: true, title: `${type} ${r.currentGroup?.groupNumber ?? '—'}`, lines: sessionLines(r.currentGroup) },
                ...(approved && r.replacementGroup
                  ? [{ id: 'new', disabled: true, tag: 'New', title: `${type} ${r.replacementGroup.groupNumber}`, lines: sessionLines(r.replacementGroup) }]
                  : []),
              ]}
            />
          </TriageSection>
        )}

        {(r.status === 'approved' || r.status === 'rejected') && (
          <Quote
            label={`Reply from ${r.reviewedBy?.fullName ?? 'the reviewer'}`}
            text={r.responseNote}
            emptyText="No reply was added."
          />
        )}

        <TriageSection
          title="Student"
          aside={
            studentLink && (
              <Button size="sm" variant="ghost" as={Link} to={studentLink} iconRight="arrowRight">
                Profile
              </Button>
            )
          }
        >
          <div className="ot-tri-panel ot-tri-facts">
            <KeyValue label="Student ID" value={<span className="ot-mono">{s?.studentId ?? '—'}</span>} />
            <KeyValue label="Major · Semester" value={s ? `${majorLabel(s.major)} · ${s.currentSemester}` : '—'} />
            <KeyValue
              label="Advisor"
              value={r.advisor ? `${r.advisor.fullName}${r.advisor._id === user?._id ? ' (you)' : ''}` : <Badge tone="warning">Unassigned</Badge>}
            />
            <KeyValue label="Schedule" value={r.studentWorkflow?.status ? <StatusBadge status={r.studentWorkflow.status} /> : '—'} />
            {r.instructors?.length > 0 && <KeyValue label="Instructors" value={r.instructors.join(', ')} />}
          </div>
        </TriageSection>

        <TriageSection title="Timeline">
          <ol className="ot-tri-timeline">
            <li>
              <span className="ot-tri-timeline__dot is-done" />
              <span>
                Sent by the student
                <span className="ot-tri-timeline__meta">{formatDateTime(r.createdAt)}</span>
              </span>
            </li>
            {pending && (
              <li>
                <span className="ot-tri-timeline__dot" />
                <span>
                  Waiting for a decision
                  <span className="ot-tri-timeline__meta">The student's schedule stays in review until this is answered.</span>
                </span>
              </li>
            )}
            {(r.status === 'approved' || r.status === 'rejected') && (
              <li>
                <span className="ot-tri-timeline__dot is-done" />
                <span>
                  {approved ? 'Approved' : 'Rejected'}
                  {r.reviewedBy ? ` by ${r.reviewedBy.fullName}${r.reviewedBy.role === 'coordinator' ? ' (Coordinator)' : ''}` : ''}
                  <span className="ot-tri-timeline__meta">{formatDateTime(r.reviewedAt)}</span>
                </span>
              </li>
            )}
            {r.status === 'withdrawn' && (
              <li>
                <span className="ot-tri-timeline__dot is-done" />
                <span>
                  Withdrawn by the student
                  <span className="ot-tri-timeline__meta">{formatDateTime(r.withdrawnAt)}</span>
                </span>
              </li>
            )}
          </ol>
        </TriageSection>
      </TriageDetail>

      <DecisionConfirm
        open={Boolean(confirm)}
        onClose={() => setConfirm(null)}
        onConfirm={decide}
        loading={saving}
        tone={confirm === 'approve' ? 'primary' : 'danger'}
        title={confirm === 'approve' ? 'Approve this change?' : 'Reject this request?'}
        confirmLabel={confirm === 'approve' ? 'Approve' : 'Reject'}
      >
        {confirm === 'approve' && selected ? (
          <p style={{ margin: 0 }}>
            {s?.fullName ?? 'The student'}'s {r.course.code} {typeLower} moves from group {current?.groupNumber} <Icon name="arrowRight" size={13} /> group{' '}
            {selected.groupNumber}. The seat moves with it and the student is notified{note.trim() ? ' with your reply' : ''}.
          </p>
        ) : (
          <p style={{ margin: 0 }}>
            {s?.fullName ?? 'The student'} keeps {r.course?.code} {typeLower} {current?.groupNumber ?? ''} and is notified{note.trim() ? ' with your reply' : ''}.
          </p>
        )}
      </DecisionConfirm>
    </>
  );
}
