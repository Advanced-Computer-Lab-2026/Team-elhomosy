import { useState } from 'react';
import { Button, ConfirmDialog, Icon, StatusBadge, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { withdrawSlotChange } from '../../m07-offerings/api';
import { TYPE_LABELS, groupCode } from '../myWeek';

/**
 * Advising students' My week (reqs 31-33 + 40-42 on one page): the parts that differ from the Normal student's.
 *  - RequestChangeNote  one muted line in the week card's top row: click a class to ask for a change, until the
 *                       deadline (req 40; the pop-up itself is Module 7's RequestChangeModal), or "Changes are closed"
 *  - MyChangeRequests   under the week: pending requests with Withdraw (req 42), then the answered ones with their
 *                       status and the Advisor / Coordinator response, collapsed under "Past requests (N)" (req 41)
 * The change-request data is Module 7's GET /offerings/my-slot-changes ({ schedule: { canRequest, reason, term },
 * groups: [{ course, slotType, group, pendingRequestId }], requests }).
 */

const STATUS_LABEL = { pending: 'Pending', approved: 'Approved', rejected: 'Rejected', withdrawn: 'Withdrawn' };
const date = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const when = (sessions = []) => sessions.map((s) => `${s.day.slice(0, 3)} ${s.startTime}`).join(', ');

/** The change-request group behind a class in the week (same course and type), or null. */
export const groupOf = (slotData, session) =>
  session ? (slotData?.groups ?? []).find((g) => String(g.course._id) === String(session.courseId) && g.slotType === session.type) ?? null : null;

/* ------------------------------------------------------------------ request a change (small note) */

/**
 * Reqs 40, 81: one short muted line in the week card's top row, beside the term: "🔒 Changes are closed" (the reason
 * in its tooltip), or, while changes are open, "⇄ Click a class to request a change, until 9 Dec 2026".
 */
export function RequestChangeNote({ slotData }) {
  const schedule = slotData?.schedule;
  if (!slotData) return null;
  const open = Boolean(schedule?.canRequest);
  const until = open && schedule.term?.advisingDeadline ? `, until ${date(schedule.term.advisingDeadline)}` : '';
  return (
    <span
      className={`m09-reqline${open ? ' is-open' : ''}`}
      title={open ? 'Click a class in your week to ask your advisor for a different group.' : schedule?.reason || 'You can no longer ask for changes to this schedule.'}
    >
      <Icon name={open ? 'swap' : 'lock'} size={13} aria-hidden="true" />
      {open ? `Click a class to request a change${until}` : 'Changes are closed'}
    </span>
  );
}

/* ------------------------------------------------------------------ my change requests */

/** "CSEN 701 Tutorial T07 · Mon 10:00" */
function SlotText({ r }) {
  return (
    <span className="m09-creq__slot">
      <b>{r.course.code}</b> {TYPE_LABELS[r.slotType]} {r.currentGroup ? groupCode(r.slotType, r.currentGroup.groupNumber) : ''}
      {r.currentGroup?.sessions?.length ? <span className="ot-muted"> · {when(r.currentGroup.sessions)}</span> : null}
    </span>
  );
}

/** The answer to a request (req 41: the response, with the approved replacement slot). */
function responseText(r) {
  if (r.status === 'withdrawn') return `You withdrew it on ${date(r.withdrawnAt)}`;
  const by = r.reviewedBy?.fullName ? ` · ${r.reviewedBy.fullName}` : '';
  const note = r.responseNote ? ` · "${r.responseNote}"` : '';
  if (r.status === 'approved' && r.replacementGroup) {
    return `Moved to ${groupCode(r.slotType, r.replacementGroup.groupNumber)} · ${when(r.replacementGroup.sessions)}${note}${by}`;
  }
  return `${r.responseNote ? `"${r.responseNote}"` : 'No message'}${by}`;
}

export function MyChangeRequests({ requests, onChanged, sectionId }) {
  const toast = useToast();
  const [withdrawing, setWithdrawing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [pastOpen, setPastOpen] = useState(false);

  const pending = requests.filter((r) => r.status === 'pending');
  const past = requests.filter((r) => r.status !== 'pending');
  if (requests.length === 0) return null;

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

  return (
    <section id={sectionId} className="m09-creq" aria-labelledby="m09-creq-title">
      <h2 id="m09-creq-title" className="m09-panel__title">
        Change requests
      </h2>

      {pending.length > 0 ? (
        <ul className="m09-creq__list">
          {pending.map((r) => (
            <li key={r._id} className="m09-creq__row">
              <SlotText r={r} />
              <span className="m09-creq__note">{r.note ? `"${r.note}"` : 'No note'}</span>
              <span className="ot-muted">Sent {date(r.createdAt)}</span>
              <StatusBadge status="Pending" />
              <Button size="sm" variant="secondary" onClick={() => setWithdrawing(r)}>
                Withdraw
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="m09-panel__note">No pending requests.</p>
      )}

      {past.length > 0 && (
        <div className="m09-creq__past">
          <button type="button" className="m09-creq__toggle" aria-expanded={pastOpen} onClick={() => setPastOpen((v) => !v)}>
            <Icon name={pastOpen ? 'chevDown' : 'chevRight'} size={14} />
            Past requests ({past.length})
          </button>
          {pastOpen && (
            <ul className="m09-creq__list">
              {past.map((r) => (
                <li key={r._id} className="m09-creq__row is-past">
                  <SlotText r={r} />
                  <span className="m09-creq__note">{responseText(r)}</span>
                  <span className="ot-muted">Sent {date(r.createdAt)}</span>
                  <StatusBadge status={STATUS_LABEL[r.status] ?? r.status} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(withdrawing)}
        onClose={() => setWithdrawing(null)}
        onConfirm={withdraw}
        loading={busy}
        tone="info"
        title="Withdraw this request?"
        confirmLabel="Withdraw request"
      >
        {withdrawing && `Your request to change your ${withdrawing.course.code} ${TYPE_LABELS[withdrawing.slotType].toLowerCase()} is cancelled. You can send a new one later.`}
      </ConfirmDialog>
    </section>
  );
}
