import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Button,
  DecisionBar,
  DecisionConfirm,
  EmptyState,
  Icon,
  Quote,
  StatusBadge,
  TriageDetail,
  TriageMessage,
  TriageSection,
  useToast,
} from '../../../components/ui';
import { useAuth } from '../../../context/AuthContext';
import useDismiss from '../../../hooks/useDismiss';
import { errorMessage } from '../../../api/client';
import WeekGrid from '../../m08-templates/components/WeekGrid';
import { decideSlotChange, fetchSlotChangeAlternatives, fetchSlotChangeRequest } from '../api';
import { formatDateTime, groupShort, majorLabel, slotStatusLabel, slotTypeLabel } from '../utils';

const NOTE_MAX = 500;

/** "Sun 11:45 – 13:15 · C7.203, Tue 08:15 – 09:45 · C7.201" for a group (without rooms: "Sun 11:45 – 13:15"). */
const sessionsLine = (group, rooms = true) =>
  (group?.sessions ?? []).map((s) => `${s.day.slice(0, 3)} ${s.startTime} – ${s.endTime}${rooms ? ` · ${s.room}` : ''}`).join(', ');

const initials = (name = '') =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0] ?? '')
    .join('')
    .toUpperCase();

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

/** One short line about a group: seats left, full, or what it clashes with. */
const seatNote = (g) =>
  g.full ? `Full (${g.assignedCount} of ${g.maxCapacity})` : g.clashes?.length ? `Clashes with ${g.clashes.join(', ')}` : `${g.remainingSeats} seats left · no clash`;

/**
 * The new group, shown exactly like the current one (T3, times and room, seats). Clicking it opens the list of
 * the other groups (no rooms there, just the times and seats); full or clashing groups can't be picked.
 */
function GroupPicker({ label, placeholder, groups, short, value, onChange }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close);
  const picked = groups.find((g) => g._id === value);
  return (
    <div className="m05-sc-pick" ref={ref}>
      <button
        type="button"
        className={`m05-sc-move__side m05-sc-pick__trigger${picked ? ' is-picked' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="m05-sc-move__label">{label}</span>
        {picked ? (
          <>
            <span className="m05-sc-move__group">{short(picked)}</span>
            <span className="m05-sc-move__when">{sessionsLine(picked)}</span>
            <span className="m05-sc-move__meta is-ok">{seatNote(picked)}</span>
          </>
        ) : (
          <span className="m05-sc-pick__placeholder">{placeholder}</span>
        )}
        <span className="m05-sc-pick__chev">
          <Icon name="chevDown" size={16} />
        </span>
      </button>
      {open && (
        <ul className="m05-sc-pick__menu" role="listbox" aria-label={label}>
          {groups.map((g) => (
            <li key={g._id}>
              <button
                type="button"
                role="option"
                aria-selected={g._id === value}
                disabled={!g.canChoose}
                className="m05-sc-opt"
                onClick={() => {
                  onChange(g._id);
                  setOpen(false);
                }}
              >
                <b>{short(g)}</b>
                <span className="m05-sc-opt__when">{sessionsLine(g, false)}</span>
                <span className={g.canChoose ? 'm05-sc-opt__ok' : 'm05-sc-opt__bad'}>{seatNote(g)}</span>
                {g._id === value ? <Icon name="check" size={14} /> : <span />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * MODULE 5, reqs 46-48: one slot-change request in the triage view.
 *  - 46: what the student asked to change and when, then the student (name, ID, major, semester, profile link),
 *        and their note (hidden when they wrote none)
 *  - 47: the current group -> the new group (GroupPicker: every other group of the same course and type with its
 *        seats left, or full / clashing, which can't be picked), and the student's week with the chosen group dashed
 *  - 48: approve (moves the seat) or reject, with an optional reply. `onDecided()` moves on to the next request.
 * Groups use their short names everywhere: T1, L2, Lab3.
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
  const typeLower = slotTypeLabel(r.slotType).toLowerCase();
  const short = (g) => groupShort(r.slotType, g?.groupNumber);
  const pending = r.status === 'pending';
  const approved = r.status === 'approved';
  const decided = approved || r.status === 'rejected';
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
      toast(confirm === 'approve' ? `Approved: ${r.course.code} moved from ${short(current)} to ${short(selected)}.` : 'Request rejected.');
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

  // The dates sit under the title; there is no separate timeline.
  const when = [
    `Sent ${formatDateTime(r.createdAt)}`,
    decided && `${approved ? 'Approved' : 'Rejected'}${r.reviewedBy ? ` by ${r.reviewedBy.fullName}` : ''} ${formatDateTime(r.reviewedAt)}`,
    r.status === 'withdrawn' && `Withdrawn ${formatDateTime(r.withdrawnAt)}`,
  ].filter(Boolean);

  // the student, right under the title: who they are, a link to their profile, and their note in their own words
  // (part of the same card, under a thin line; nothing shows when they wrote no note)
  const studentCard = s && (
    <div className="m05-sc-student">
      <div className="m05-sc-student__row">
        <span className="m05-sc-student__avatar" aria-hidden="true">
          {initials(s.fullName)}
        </span>
        <span className="m05-sc-student__text">
          <b>{s.fullName}</b>
          <span>
            <span className="ot-mono">{s.studentId ?? '—'}</span> · {majorLabel(s.major)} · Semester {s.currentSemester ?? '—'}
          </span>
        </span>
        {studentLink && (
          <Button size="sm" variant="ghost" as={Link} to={studentLink} iconRight="arrowRight" className="m05-sc-student__link">
            Profile
          </Button>
        )}
      </div>
      {r.note && (
        <blockquote className="m05-sc-student__note">"{r.note}"</blockquote>
      )}
    </div>
  );

  // A group as one compact block (not a card): T1, its times, its seats.
  const groupBlock = (g, label) => (
    <div className="m05-sc-move__side">
      <span className="m05-sc-move__label">{label}</span>
      <span className="m05-sc-move__group">{short(g)}</span>
      <span className="m05-sc-move__when">{sessionsLine(g) || '—'}</span>
      {g?.maxCapacity ? (
        <span className="m05-sc-move__meta">
          {g.assignedCount} of {g.maxCapacity} seats
        </span>
      ) : null}
    </div>
  );

  const arrow = (
    <span className="m05-sc-move__arrow" aria-hidden="true">
      <Icon name="arrowRight" size={18} />
    </span>
  );

  const decision = pending && (
    <DecisionBar note={note} onNote={setNote} maxLength={NOTE_MAX} placeholder={`Reply to ${firstName} (optional)`} error={saveError}>
      <Button onClick={() => setConfirm('reject')}>Reject</Button>
      <Button variant="primary" disabled={!selected} data-triage-approve onClick={() => setConfirm('approve')}>
        {selected ? `Approve ${short(selected)}` : `Choose a ${typeLower} to approve`}
      </Button>
    </DecisionBar>
  );

  return (
    <>
      <TriageDetail
        title={`${r.course?.code ?? ''} Slot Change`}
        subtitle={[r.course?.name, r.term?.name, ...when].filter(Boolean).join(' · ')}
        status={<StatusBadge status={slotStatusLabel(r.status)} />}
        decision={decision}
      >
        {studentCard}

        {pending ? (
          <>
            <TriageSection title={`Move to another ${typeLower}`}>
              {altsError && <p className="ot-tri-text" style={{ color: 'var(--danger)' }}>{altsError}</p>}
              {!alts && !altsError && <span className="ot-muted">Loading the other groups…</span>}
              {alts && alts.alternatives.length === 0 ? (
                <EmptyState icon="swap" title={`No other ${typeLower} groups`} description={`${r.course.code} has only ${short(current)}, so the request can only be rejected.`} />
              ) : (
                alts && (
                  <div className="m05-sc-move">
                    {groupBlock(current, 'Current')}
                    {arrow}
                    <GroupPicker
                      label={`New ${typeLower}`}
                      placeholder={`Choose a ${typeLower}`}
                      groups={alts.alternatives}
                      short={short}
                      value={selectedId}
                      onChange={setSelectedId}
                    />
                  </div>
                )
              )}
            </TriageSection>

            {alts && (
              <TriageSection title={selected ? `Week with ${short(selected)}` : `Current week (${short(current)})`}>
                <div style={{ overflowX: 'auto' }}>
                  <WeekGrid sessions={previewSessions(alts, selected ?? current, Boolean(selected))} compact rowHeight={38} />
                </div>
                <span className="ot-muted" style={{ fontSize: 13 }}>
                  {selected ? `The dashed block is ${short(selected)}; everything else stays as it is.` : `Choose a ${typeLower} above to preview the change.`}
                </span>
              </TriageSection>
            )}
          </>
        ) : (
          <TriageSection title={approved ? 'Change made' : `Requested ${typeLower} change`}>
            <div className="m05-sc-move">
              {groupBlock(r.currentGroup, approved ? 'Was in' : 'In')}
              {arrow}
              {approved && r.replacementGroup ? (
                groupBlock(r.replacementGroup, 'Moved to')
              ) : (
                <div className="m05-sc-move__side">
                  <span className="m05-sc-move__label">Outcome</span>
                  <span className="m05-sc-move__when">{r.status === 'withdrawn' ? 'Withdrawn by the student' : `Stays in ${short(r.currentGroup)}`}</span>
                </div>
              )}
            </div>
          </TriageSection>
        )}

        {decided && <Quote label={`Reply from ${r.reviewedBy?.fullName ?? 'the reviewer'}`} text={r.responseNote} hideEmpty />}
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
            {s?.fullName ?? 'The student'}'s {r.course.code} {typeLower} moves from {short(current)} <Icon name="arrowRight" size={13} /> {short(selected)}. The seat
            moves with it and the student is notified{note.trim() ? ' with your reply' : ''}.
          </p>
        ) : (
          <p style={{ margin: 0 }}>
            {s?.fullName ?? 'The student'} stays in {r.course?.code} {short(current)} and is notified{note.trim() ? ' with your reply' : ''}.
          </p>
        )}
      </DecisionConfirm>
    </>
  );
}
