import { useEffect, useState } from 'react';
import { Button, Icon, Modal, Pagination, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { toneForStatus } from '../../../config/statusTones';
import { withdrawSlotChange } from '../../m07-offerings/api';
import { TYPE_LABELS, groupCode } from '../myWeek';

/**
 * Advising students' My week (reqs 31-33 + 40-42 on one page): the parts that differ from the Normal student's.
 *  - RequestChangeNote  a small note in the side column under Registered courses: click a class to ask for a change,
 *                       until the deadline (req 40; the pop-up itself is Module 7's RequestChangeModal), or why
 *                       changes are closed
 *  - RequestsModal      the "Pending requests" and "Past requests" pop-ups (from the page header): pending ones with
 *                       an inline Withdraw (req 42), answered ones with their status and the Advisor / Coordinator
 *                       response (req 41); two-line rows, 4 to a page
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
 * Reqs 40, 81: a small note in the side column under Registered courses: "Request a change" (click a class in your
 * week, until the deadline) while changes are open, or "Changes are closed" with the reason.
 */
export function RequestChangeNote({ slotData }) {
  const schedule = slotData?.schedule;
  if (!slotData) return null;
  return (
    <aside className="m09-reqnote" aria-label="Request a change">
      <span className="m09-reqnote__icon" aria-hidden="true">
        <Icon name={schedule?.canRequest ? 'swap' : 'lock'} size={16} />
      </span>
      <span className="m09-reqnote__text">
        {schedule?.canRequest ? (
          <>
            <b>Request a change</b>
            <span>
              Click a class in your week to ask your advisor for a different group
              {schedule.term?.advisingDeadline ? `, until ${date(schedule.term.advisingDeadline)}` : ''}.
            </span>
          </>
        ) : (
          <>
            <b>Changes are closed</b>
            <span>{schedule?.reason || 'You can no longer ask for changes to this schedule.'}</span>
          </>
        )}
      </span>
    </aside>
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

/** A request's status as coloured text (statusTones: Pending amber, Approved green, Rejected red, Withdrawn grey). */
function StatusText({ status }) {
  const label = STATUS_LABEL[status] ?? status;
  return <span className={`m09-creq__status is-${toneForStatus(label)}`}>{label}</span>;
}

const PAGE_SIZE = 4; // so a pop-up never needs a scroll bar at 1440 x 900

/**
 * Reqs 41-42: one of the advising student's two request pop-ups, opened from the page header, from the data the page
 * already has (slotData.requests, Module 7's GET /offerings/my-slot-changes). No tabs, no headings, no boxes: each
 * request is a two-line row between hairlines, 4 to a page (shared Pagination).
 *   line 1  "CSEN 701 Tutorial T01 · Mon 11:45"           the status as coloured text on the right
 *   line 2  (muted) the note (pending) or the Advisor's / Coordinator's response and who (past; an approved one also
 *           names the new group) · "Sent 26 Nov 2026"
 *   kind="pending"  Withdraw on the right of each row; it asks inline ("Confirm withdraw" / "Cancel", no second
 *                   pop-up), withdraws (same API call and toast as before) and calls onChanged, so the row moves to
 *                   Past requests and both header counts refresh. Empty: "No pending requests."
 *   kind="past"     Empty: "No past requests yet."
 */
export function RequestsModal({ kind, open, onClose, requests = [], onChanged }) {
  const toast = useToast();
  const isPending = kind === 'pending';
  const [confirmId, setConfirmId] = useState(null); // the pending request whose Withdraw is being confirmed
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(1);

  const items = requests.filter((r) => (r.status === 'pending') === isPending);
  const pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  useEffect(() => {
    if (page > pages) setPage(pages); // a withdrawn request leaves the list: stay on a real page
  }, [page, pages]);
  useEffect(() => {
    if (!open) setConfirmId(null);
  }, [open]);

  const withdraw = async (r) => {
    setBusy(true);
    try {
      await withdrawSlotChange(r._id);
      toast('Your request was withdrawn.');
    } catch (err) {
      toast(errorMessage(err), { tone: 'danger' });
    } finally {
      setBusy(false);
      setConfirmId(null);
      onChanged?.();
    }
  };

  const shown = items.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <Modal open={open} onClose={onClose} title={isPending ? 'Pending requests' : 'Past requests'} width={640} className="m09-creqpop">
      {items.length === 0 ? (
        <p className="m09-creq__empty">{isPending ? 'No pending requests.' : 'No past requests yet.'}</p>
      ) : (
        <>
          <ul className="m09-creq__list">
            {shown.map((r) => {
              const confirming = confirmId === r._id;
              const detail = isPending ? (r.note ? `"${r.note}"` : 'No note') : responseText(r);
              return (
                <li key={r._id} className="m09-creq__row">
                  <div className="m09-creq__main">
                    <div className="m09-creq__line">
                      <SlotText r={r} />
                      <StatusText status={r.status} />
                    </div>
                    <p className="m09-creq__meta">
                      {detail} · Sent {date(r.createdAt)}
                    </p>
                  </div>
                  {isPending && (
                    <span className="m09-creq__actions">
                      {confirming ? (
                        <>
                          <Button size="sm" variant="primary" loading={busy} onClick={() => withdraw(r)}>
                            Confirm withdraw
                          </Button>
                          <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirmId(null)}>
                            Cancel
                          </Button>
                        </>
                      ) : (
                        <Button size="sm" variant="secondary" disabled={busy} onClick={() => setConfirmId(r._id)}>
                          Withdraw
                        </Button>
                      )}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
          {items.length > PAGE_SIZE && <Pagination page={page} total={items.length} pageSize={PAGE_SIZE} onChange={setPage} label={isPending ? 'Pending requests pages' : 'Past requests pages'} />}
        </>
      )}
    </Modal>
  );
}
