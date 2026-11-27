import { useCallback, useEffect, useRef, useState } from 'react';
import { useBackLink } from '../../../hooks/useCameFrom';
import {
  Button,
  DecisionBar,
  DecisionConfirm,
  EmptyState,
  Icon,
  Quote,
  RequestHeader,
  StatusBadge,
  TriageDetail,
  TriageMessage,
  TriageRefreshing,
  TriageSection,
  useToast,
  useTriageDetail,
} from '../../../components/ui';
import { parallel } from '../../../hooks';
import { useAuth } from '../../../context/AuthContext';
import useDismiss from '../../../hooks/useDismiss';
import { errorMessage } from '../../../api/client';
import WeekGrid from '../../m08-templates/components/WeekGrid';
import StudentWeekGrid from '../../m09-schedules/components/StudentWeekGrid';
import { decideSlotChange, fetchSlotChangeAlternatives, fetchSlotChangeRequest } from '../api';
import { invalidateAdvisingData } from '../journey/queue';
import { formatDate, groupShort, majorLabel, slotStatusLabel, slotTypeLabel } from '../utils';

const NOTE_MAX = 500;

/** "Sun 11:45 – 13:15 · C7.203, Tue 08:15 – 09:45 · C7.201" for a group (without rooms: "Sun 11:45 – 13:15"). */
const sessionsLine = (group, rooms = true) =>
  (group?.sessions ?? []).map((s) => `${s.day.slice(0, 3)} ${s.startTime} – ${s.endTime}${rooms ? ` · ${s.room}` : ''}`).join(', ');


/**
 * The student's week: their other classes, plus the current group outlined in red and, once one is chosen, the new
 * group outlined in blue (the legend above the grid says which is which).
 */
function previewSessions(data, current, picked) {
  const codes = [...new Set([...data.weekSessions.map((s) => s.code), data.course.code])];
  const color = (code) => codes.indexOf(code) % 5;
  const week = data.weekSessions.map((s) => ({ ...s, color: color(s.code) }));
  const mark = (slot, variant) =>
    (slot?.sessions ?? []).map((s) => ({
      ...s,
      code: data.course.code,
      name: data.course.name,
      type: data.slotType,
      color: color(data.course.code),
      variant,
      groupNumber: slot.groupNumber,
    }));
  return [...week, ...mark(current, 'leaving'), ...(picked ? mark(picked, 'arriving') : [])];
}

/** "Morning" before noon, otherwise "Afternoon" (from the group's first session), or null when there are no times. */
const partOfDay = (g) => {
  const hour = Number(String(g?.sessions?.[0]?.startTime ?? '').split(':')[0]);
  return Number.isFinite(hour) && g?.sessions?.length ? (hour < 12 ? 'Morning' : 'Afternoon') : null;
};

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
            <span className="m05-sc-move__meta">
              {picked.assignedCount} of {picked.maxCapacity} seats
              <span className="m05-sc-ok">{` · ${[partOfDay(picked), 'no clash'].filter(Boolean).join(' · ')}`}</span>
            </span>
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
 * MODULE 5, reqs 46-48: one slot change request in the triage view.
 *  - 46: the shared request header (RequestHeader): the student with the status, "View profile", ID · major ·
 *        semester · sent date, and their note (nothing shows when they wrote none), then the course
 *  - 47: the current group (red, "Requested to leave") -> the new group (blue; GroupPicker: every other group of the
 *        same course and type, full or clashing ones can't be picked), and the student's week with the current group
 *        outlined in red and the chosen one in blue
 *  - 48: approve (moves the seat) or reject, with an optional reply. `onDecided()` moves on to the next request.
 * Groups use their short names everywhere: T1, L2, Lab3.
 */
/** One slot change request with its alternatives (only a pending one has them), fetched together. */
export function loadSlotDetail(id, pending = true) {
  return parallel({
    request: () => fetchSlotChangeRequest(id).then((res) => res.request),
    alts: () => (pending ? fetchSlotChangeAlternatives(id).then((value) => ({ value }), (err) => ({ error: errorMessage(err) })) : null),
  }).then(({ request, alts }) => ({ request, alts: alts?.value ?? null, altsError: alts?.error ?? '' }));
}

export default function SlotChangeTriage({ id, pendingHint = true, onDecided }) {
  const backLink = useBackLink('Slot changes'); // the student page's breadcrumb returns here
  const { user } = useAuth();
  const toast = useToast();
  const isCoordinator = user?.role === 'coordinator';
  // The request and its alternatives are read together (and with the list, for the first one), not one after the other.
  const q = useTriageDetail('slot', id, (rid) => loadSlotDetail(rid, pendingHint));
  const [altsLive, setAltsLive] = useState(null); // newer alternatives, after a decision that failed
  const request = q.data?.request ?? null;
  const alts = altsLive ?? q.data?.alts ?? null;
  const altsError = q.data?.altsError ?? '';
  const [selectedId, setSelectedId] = useState(null);
  const [note, setNote] = useState('');
  const [confirm, setConfirm] = useState(null); // 'approve' | 'reject'
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    setSelectedId(null);
    setNote('');
    setSaveError('');
    setAltsLive(null);
  }, [id]);

  if (!q.ready || q.error) return <TriageMessage error={q.error} onRetry={q.retry} />;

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
  // the viewer decided this request themselves: say "you", not their own name
  const reviewedByMe = Boolean(r.reviewedBy) && String(r.reviewedBy._id) === String(user?._id);

  const decide = async () => {
    setSaving(true);
    setSaveError('');
    try {
      await decideSlotChange(r._id, {
        decision: confirm,
        replacementGroupId: confirm === 'approve' ? selectedId : undefined,
        responseNote: note.trim(),
      });
      invalidateAdvisingData(); // the work queue changes with a decision
      toast(confirm === 'approve' ? `Approved: ${r.course.code} moved from ${short(current)} to ${short(selected)}.` : 'Request rejected.');
      setConfirm(null);
      onDecided?.();
    } catch (err) {
      setSaveError(errorMessage(err));
      setConfirm(null);
      // seats or the schedule may have changed meanwhile
      fetchSlotChangeAlternatives(r._id)
        .then((res) => {
          setAltsLive(res);
          setSelectedId((sel) => (res.alternatives.some((g) => g._id === sel && g.canChoose) ? sel : null));
        })
        .catch(() => {});
    } finally {
      setSaving(false);
    }
  };

  // The dates sit under the title; there is no separate timeline.
  const when = [
    `Sent ${formatDate(r.createdAt)}`,
    decided && `${approved ? 'Approved' : 'Rejected'}${r.reviewedBy ? ` by ${reviewedByMe ? 'you' : r.reviewedBy.fullName}` : ''} ${formatDate(r.reviewedAt)}`,
    r.status === 'withdrawn' && `Withdrawn ${formatDate(r.withdrawnAt)}`,
  ].filter(Boolean);

  // the shared request header: who, the status, the profile link, ID · major · semester · when it was sent, their note
  const header = (
    <RequestHeader
      name={s?.fullName ?? 'Student'}
      status={<StatusBadge status={slotStatusLabel(r.status)} />}
      profile={studentLink ? { to: studentLink, state: backLink } : null}
      meta={[
        s?.studentId && <span className="ot-mono">{s.studentId}</span>,
        s?.major && majorLabel(s.major),
        s?.currentSemester && `Semester ${s.currentSemester}`,
        ...when,
      ]}
      note={r.note}
      course={{ code: r.course?.code, name: r.course?.name }}
    />
  );

  // A group as one compact block (not a card): T1, its times, its seats.
  const groupBlock = (g, label, leaving = false) => (
    <div className={`m05-sc-move__side${leaving ? ' is-leaving' : ''}`}>
      <span className="m05-sc-move__labelrow">
        <span className="m05-sc-move__label">{label}</span>
        {leaving && <span className="m05-sc-move__tag">Requested to leave</span>}
      </span>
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
        {selected ? `Approve move to ${short(selected)}` : `Choose a ${typeLower} to approve`}
      </Button>
    </DecisionBar>
  );

  return (
    <>
      <TriageRefreshing active={q.refreshing}>
      <TriageDetail decision={decision}>
        {header}

        {pending ? (
          <>
            <TriageSection>
              {altsError && <p className="ot-tri-text" style={{ color: 'var(--danger)' }}>{altsError}</p>}
              {!alts && !altsError && <span className="ot-muted">Loading the other groups…</span>}
              {alts && alts.alternatives.length === 0 ? (
                <EmptyState icon="swap" title={`No other ${typeLower} groups`} description={`${r.course.code} has only ${short(current)}, so the request can only be rejected.`} />
              ) : (
                alts && (
                  <div className="m05-sc-move">
                    {groupBlock(current, 'Current', true)}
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
              <TriageSection
                title="Weekly schedule"
                aside={
                  <span className="m05-sc-legend">
                    <span>
                      <i className="is-leaving" />
                      Current {typeLower}
                    </span>
                    <span>
                      <i className="is-arriving" />
                      New {typeLower}
                    </span>
                  </span>
                }
              >
                <div style={{ overflowX: 'auto' }}>
                  <WeekGrid sessions={previewSessions(alts, current, selected)} compact rowHeight={38} />
                </div>
                {!selected && (
                  <span className="ot-muted" style={{ fontSize: 13 }}>
                    Choose a {typeLower} above to preview the change.
                  </span>
                )}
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

        {!pending && s?._id && (
          <TriageSection title="Weekly schedule">
            <StudentWeekGrid studentId={s._id} />
          </TriageSection>
        )}

        {decided && <Quote label={reviewedByMe ? 'Your reply' : `Reply from ${r.reviewedBy?.fullName ?? 'the reviewer'}`} text={r.responseNote} hideEmpty />}
      </TriageDetail>
      </TriageRefreshing>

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
            {s?.fullName ?? 'The student'}'s {r.course.code} {typeLower} moves from {short(current)} to {short(selected)}.{' '}
            {note.trim() ? `${s?.fullName?.split(' ')[0] ?? 'The student'} gets your reply.` : `${s?.fullName?.split(' ')[0] ?? 'The student'} is notified.`}
          </p>
        ) : (
          <p style={{ margin: 0 }}>
            {s?.fullName ?? 'The student'} stays in {r.course?.code} {short(current)} and {note.trim() ? 'gets your reply' : 'is notified'}.
          </p>
        )}
      </DecisionConfirm>
    </>
  );
}
