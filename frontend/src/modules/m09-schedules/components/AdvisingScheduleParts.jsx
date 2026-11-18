import { useEffect, useState } from 'react';
import { Button, ConfirmDialog, DataTable, EmptyState, Icon, StatusBadge, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { requestSlotChange, withdrawSlotChange } from '../../m07-offerings/api';
import { TYPE_LABELS, groupCode } from '../myWeek';

/**
 * Advising students' My schedule (reqs 31-33 + 40-42 on one page): the parts that differ from the Normal student's.
 *  - CourseStrip       the registered courses as a row of cards above the week (req 32); click one to highlight it
 *  - ChangeRequestPanel beside the week: pick a class in the week, add a note, send (req 40)
 *  - MyChangeRequests  under the week: every request, its answer, Withdraw on pending ones (reqs 41-42)
 * The change-request data is Module 7's GET /offerings/my-slot-changes ({ schedule: { canRequest, reason, term },
 * groups: [{ course, slotType, group, pendingRequestId }], requests }).
 */

const STATUS_LABEL = { pending: 'Pending', approved: 'Approved', rejected: 'Rejected', withdrawn: 'Withdrawn' };
const date = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const when = (sessions = []) => sessions.map((s) => `${s.day.slice(0, 3)} ${s.startTime}`).join(', ');

/** The change-request group behind a class in the week (same course and type), or null. */
export const groupOf = (slotData, session) =>
  session ? (slotData?.groups ?? []).find((g) => String(g.course._id) === String(session.courseId) && g.slotType === session.type) ?? null : null;

/* ------------------------------------------------------------------ registered courses */

export function CourseStrip({ courses, selectedId, onSelect }) {
  const hours = courses.reduce((n, c) => n + (c.credits || 0), 0);
  return (
    <section className="m09-strip" aria-labelledby="m09-strip-title">
      <div className="m09-strip__head">
        <h2 id="m09-strip-title" className="m09-panel__title">
          Registered courses
        </h2>
        <span className="m09-panel__note">
          <b>
            {courses.length} {courses.length === 1 ? 'course' : 'courses'} · {hours} h
          </b>{' '}
          · click one to see its classes
        </span>
      </div>
      <div className="m09-strip__cards">
        {courses.map((c) => {
          const on = c.id === selectedId;
          return (
            <button
              key={c.id}
              type="button"
              className={`m09-strip__card${on ? ' is-selected' : ''}`}
              style={{ '--m09-bg': `var(--course-${c.tone}-bg)`, '--m09-fg': `var(--course-${c.tone}-fg)` }}
              aria-pressed={on}
              onClick={() => onSelect(on ? null : c.id)}
            >
              <span className="m09-strip__top">
                <b>{c.code}</b>
                <b>{c.credits} h</b>
              </span>
              <span className="m09-strip__name">{c.name}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ request a change */

export function ChangeRequestPanel({ picked, slotData, onSent }) {
  const toast = useToast();
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    setNote('');
    setError('');
  }, [picked?.key]);

  const schedule = slotData?.schedule;
  const item = groupOf(slotData, picked);
  const type = picked ? TYPE_LABELS[picked.type].toLowerCase() : '';

  const send = async () => {
    setSending(true);
    setError('');
    try {
      await requestSlotChange({ courseId: item.course._id, slotType: item.slotType, note: note.trim() });
      toast(`Your request to change ${item.course.code} ${type} was sent to your advisor.`);
      onSent?.();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSending(false);
    }
  };

  let body;
  if (!schedule?.canRequest) {
    body = (
      <>
        <b className="m09-req__title">Changes are closed</b>
        <p className="m09-panel__note">{schedule?.reason || 'You can no longer ask for changes to this schedule.'}</p>
      </>
    );
  } else if (!picked) {
    body = (
      <>
        <b className="m09-req__title">Pick a class in the week</b>
        <p className="m09-panel__note">
          Choose the lecture, tutorial or lab you want moved. Your advisor picks the new slot. You can ask until{' '}
          {date(schedule.term?.advisingDeadline)}.
        </p>
      </>
    );
  } else {
    body = (
      <>
        <b className="m09-req__title">
          {picked.code} · {TYPE_LABELS[picked.type]} {groupCode(picked.type, picked.groupNumber)}
        </b>
        <span className="m09-panel__note">
          {picked.name} · now {picked.day.slice(0, 3)} {picked.startTime}, {picked.room}
        </span>
        {!item ? (
          <p className="m09-panel__note">This class can't be changed from here.</p>
        ) : item.pendingRequestId ? (
          <p className="m09-req__pending">
            <Icon name="clock" size={14} /> You already asked to change this {type}. Your advisor will answer it; you can withdraw it below.
          </p>
        ) : (
          <>
            <div className="ot-field">
              <label htmlFor="m09-req-note">
                Preference note <span className="ot-muted">(optional)</span>
              </label>
              <textarea
                id="m09-req-note"
                className="m09-req__note"
                rows={4}
                maxLength={500}
                value={note}
                placeholder="e.g. Any group on Tuesday or Thursday"
                onChange={(e) => setNote(e.target.value)}
              />
            </div>
            <span className="m09-panel__note">Your advisor picks the new slot. You can't move it yourself.</span>
            {error && <p className="m09-req__error">{error}</p>}
            <Button variant="primary" block loading={sending} onClick={send}>
              Send change request
            </Button>
          </>
        )}
      </>
    );
  }

  return (
    <aside className="m09-req" aria-label="Request a change">
      <span className="m09-panel__eyebrow">Request a change</span>
      {body}
    </aside>
  );
}

/* ------------------------------------------------------------------ my change requests */

export function MyChangeRequests({ requests, onChanged }) {
  const toast = useToast();
  const [withdrawing, setWithdrawing] = useState(null);
  const [busy, setBusy] = useState(false);

  const withdraw = async () => {
    setBusy(true);
    try {
      await withdrawSlotChange(withdrawing._id);
      toast('Your request was withdrawn.');
    } catch (err) {
      toast(errorMessage(err), { tone: 'danger' });
    } finally {
      setBusy(false);
      setWithdrawing(null);
      onChanged?.();
    }
  };

  const response = (r) => {
    if (r.status === 'pending') return <span className="ot-muted">Waiting for your advisor</span>;
    if (r.status === 'withdrawn') return <span className="ot-muted">You withdrew it on {date(r.withdrawnAt)}</span>;
    if (r.status === 'approved' && r.replacementGroup)
      return (
        <span>
          Moved to <b>group {r.replacementGroup.groupNumber}</b> · {when(r.replacementGroup.sessions)}
          {r.responseNote ? <span className="ot-muted"> · "{r.responseNote}"</span> : null}
        </span>
      );
    return <span className="ot-muted">{r.responseNote ? `"${r.responseNote}"` : 'No message'}{r.reviewedBy ? ` · ${r.reviewedBy.fullName}` : ''}</span>;
  };

  return (
    <section className="m09-panel" aria-labelledby="m09-requests-title">
      <h2 id="m09-requests-title" className="m09-panel__title">
        My change requests
      </h2>
      <DataTable
        caption="My change requests"
        rows={requests}
        columns={[
          {
            key: 'slot',
            header: 'Slot',
            render: (r) => (
              <span>
                <b>{r.course.code}</b> {TYPE_LABELS[r.slotType]} {r.currentGroup ? `group ${r.currentGroup.groupNumber}` : ''}
                {r.currentGroup?.sessions?.length ? <span className="ot-muted"> · {when(r.currentGroup.sessions)}</span> : null}
              </span>
            ),
          },
          { key: 'note', header: 'My note', render: (r) => (r.note ? <span className="ot-muted">{r.note}</span> : <span className="ot-muted">—</span>) },
          { key: 'sent', header: 'Sent', render: (r) => date(r.createdAt) },
          { key: 'status', header: 'Status', render: (r) => <StatusBadge status={STATUS_LABEL[r.status] ?? r.status} /> },
          { key: 'response', header: 'Response', render: response },
          {
            key: 'actions',
            header: '',
            align: 'right',
            render: (r) =>
              r.status === 'pending' ? (
                <Button size="sm" variant="ghost" onClick={() => setWithdrawing(r)}>
                  Withdraw
                </Button>
              ) : null,
          },
        ]}
        empty={<EmptyState icon="swap" title="No change requests yet" description="Pick a class in the week to ask your advisor for a different group." />}
      />
      <p className="m09-panel__note">Only pending requests can be withdrawn. Your schedule is processed once every request is answered.</p>
      <ConfirmDialog
        open={Boolean(withdrawing)}
        onClose={() => setWithdrawing(null)}
        onConfirm={withdraw}
        loading={busy}
        tone="info"
        title="Withdraw this request?"
        confirmLabel="Withdraw request"
      >
        {withdrawing && `Your request to change your ${withdrawing.course.code} ${withdrawing.slotType} is cancelled. You can send a new one later.`}
      </ConfirmDialog>
    </section>
  );
}
