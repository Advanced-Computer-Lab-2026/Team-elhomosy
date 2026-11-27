import { useState } from 'react';
import {
  Badge,
  Button,
  DecisionBar,
  DecisionConfirm,
  Icon,
  RequestHeader,
  TriageDetail,
  TriageMessage,
  TriageRefreshing,
  useTriageDetail,
  useToast,
} from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { useBackLink } from '../../../hooks/useCameFrom';
import { majorLabel } from '../../m05-advisors/utils';
import { useAuth } from '../../../context/AuthContext';
import './extra-hours.css';
import { decideExtraHoursRequest, fetchExtraHoursRequest, withdrawExtraHoursRequest } from '../api';
import { DECISION_TONE, KIND_LABEL, formatDate, money } from '../extraHours';

/** One eligibility check: a tick or a cross with its text. */
function Check({ ok, children }) {
  return (
    <li>
      <Icon name={ok ? 'check' : 'x'} size={16} className={ok ? 'is-ok' : 'is-bad'} />
      <span>{children}</span>
    </li>
  );
}

const TickIcon = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);
const CrossIcon = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);

/** One eligibility rule (req 83): a tick or a cross; a broken rule is highlighted. */
function Rule({ ok, children }) {
  return (
    <div className={ok ? 'm08-eh-check' : 'm08-eh-check m08-eh-check--bad'}>
      <span className="m08-eh-check__icon">{ok ? <TickIcon /> : <CrossIcon />}</span>
      <div className="m08-eh-check__body">{children}</div>
    </div>
  );
}

/**
 * Req 83's hour limit as a bar: the standard allowance, plus hours other active requests of this student already use
 * (live checks only), plus the hours of this request, against the most allowed.
 * Within the limit: "30 of 31 h · 1 h to spare". Over it: highlighted, with the hours over in the danger colour.
 */
function HourLimit({ standard, used = 0, requested, max }) {
  const total = standard + used + requested;
  const scale = Math.max(total, max) || 1;
  const pct = (n) => `${(Math.max(0, n) / scale) * 100}%`;
  const usedLegend = used > 0 && (
    <span>
      <span className="m08-eh-swatch m08-eh-bar__used" aria-hidden="true" />+{used} h in other requests
    </span>
  );
  if (total > max) {
    const over = total - max;
    return (
      <Rule ok={false}>
        <span>
          <strong>Over the hour limit:</strong> {total} h in total, {max} h allowed
        </span>
        <div className="m08-eh-bar" role="img" aria-label={`${standard} standard hours${used ? `, ${used} hours in other requests` : ''} and ${requested} requested hours: ${over} hours over the ${max} hour limit`}>
          <span className="m08-eh-bar__std" style={{ width: pct(Math.min(standard, max)) }} />
          <span className="m08-eh-bar__used" style={{ width: pct(Math.min(used, Math.max(0, max - standard))) }} />
          <span className="m08-eh-bar__req" style={{ width: pct(Math.max(0, max - standard - used)) }} />
          <span className="m08-eh-bar__over" style={{ width: pct(over) }} />
        </div>
        <div className="m08-eh-legend">
          <span>{standard} h standard allowance</span>
          {usedLegend}
          <span className="m08-eh-legend__over">+{over} h over</span>
        </div>
      </Rule>
    );
  }
  const spare = max - total;
  return (
    <div className="m08-eh-limit">
      <span>
        Within the hour limit: <strong>{total} of {max} h</strong> · {spare ? `${spare} h to spare` : 'right at the limit'}
      </span>
      <div className="m08-eh-bar" role="img" aria-label={`${standard} standard hours${used ? `, ${used} hours in other requests` : ''} and ${requested} requested hours out of ${max} allowed`}>
        <span className="m08-eh-bar__std" style={{ width: pct(standard) }} />
        <span className="m08-eh-bar__used" style={{ width: pct(used) }} />
        <span className="m08-eh-bar__req" style={{ width: pct(requested) }} />
      </div>
      <div className="m08-eh-legend">
        <span>
          <span className="m08-eh-swatch m08-eh-bar__std" aria-hidden="true" />
          {standard} h standard
        </span>
        {usedLegend}
        <span>
          <span className="m08-eh-swatch m08-eh-bar__req" aria-hidden="true" />+{requested} h requested
        </span>
        <span className="m08-eh-legend__end">max {max} h</span>
      </div>
    </div>
  );
}

/**
 * The decision as three steps: Requested -> the decision (awaiting / approved / rejected / withdrawn) -> Settlement.
 * steps: [{ state: 'done' | 'now' | 'idle' | 'bad', title, who?, when?, note?, warn? }]. A dashed line leads to the
 * step that is waiting.
 */
function Steps({ steps }) {
  return (
    <ol className="m08-ehx-steps">
      {steps.map((st, i) => (
        <li key={st.title} className={`m08-ehx-step is-${st.state}`}>
          <span className="m08-ehx-step__track">
            <span className="m08-ehx-step__dot">
              {st.state === 'done' && <Icon name="check" size={13} strokeWidth={3} />}
              {st.state === 'bad' && <Icon name="x" size={13} strokeWidth={3} />}
              {st.state === 'now' && <Icon name="clock" size={13} />}
            </span>
            {steps[i + 1] && <span className={`m08-ehx-step__line${steps[i + 1].state === 'now' ? ' is-dashed' : ''}`} />}
          </span>
          <b className="m08-ehx-step__title">{st.title}</b>
          {st.who && <span className="m08-ehx-step__who">{st.who}</span>}
          {st.when && <span className="m08-ehx-step__when">{st.when}</span>}
          {st.note && <span className={`m08-ehx-step__note${st.warn ? ' is-warn' : ''}`}>{st.note}</span>}
        </li>
      ))}
    </ol>
  );
}

/**
 * MODULE 8, one extra-hours request in the triage view (req 84): student, Advisor, courses and hours, the
 * eligibility checks, the itemized cost, the decision and the settlement.
 *  - Coordinator, pending: Approve / Reject with a required reply (req 87)
 *  - the Advisor who sent it, pending: Withdraw (req 96)
 */
/** One extra-hours request (also used by the page to open the first one together with its list). */
export const loadExtraHoursDetail = (id) => fetchExtraHoursRequest(id);

export default function ExtraHoursTriage({ id, isCoordinator, onChanged }) {
  const toast = useToast();
  const { user } = useAuth();
  const q = useTriageDetail('extra-hours', id, loadExtraHoursDetail);
  const r = q.data ?? null;
  const [note, setNote] = useState('');
  const [confirm, setConfirm] = useState(null); // 'approve' | 'reject' | 'withdraw'
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState(''); // the server refused: the red box
  const [noteError, setNoteError] = useState(''); // the reply is missing: under the reply field
  const backLink = useBackLink('Extra hours'); // the student page's breadcrumb returns to this request

  if (!q.ready || q.error) return <TriageMessage error={q.error} onRetry={q.retry} />;

  const pending = r.status === 'pending';
  // Pending: the checks the approval would run NOW (req 87); decided: the snapshot saved when the request was sent
  const live = pending ? r.liveChecks : null;
  const c = live ?? r.checks ?? {};
  const blocked = Boolean(live?.problems?.length);
  const s = r.student;
  const firstName = r.advisor?.fullName ?? 'the Advisor';
  const studentFirst = s?.fullName?.split(' ')[0] ?? 'the student';
  const decidedByMe = Boolean(r.decidedBy) && String(r.decidedBy._id) === String(user?._id);

  const ask = (kind) => {
    setActionError('');
    if (kind !== 'withdraw' && !note.trim()) {
      setNoteError('Write a reply to the advisor');
      return;
    }
    setNoteError('');
    setConfirm(kind);
  };

  const submit = async () => {
    setBusy(true);
    try {
      if (confirm === 'withdraw') {
        await withdrawExtraHoursRequest(r._id);
        toast(`${r.reference} withdrawn`);
      } else {
        await decideExtraHoursRequest(r._id, confirm, note.trim());
        toast(`${r.reference} ${confirm === 'approve' ? 'approved' : 'rejected'}`);
      }
      setConfirm(null);
      onChanged?.();
    } catch (err) {
      setActionError(errorMessage(err));
      setConfirm(null);
    } finally {
      setBusy(false);
    }
  };

  // the hour limit and the failed checks, for the Eligibility pill
  const std = c.standardAllowance ?? 0;
  const usedHours = live ? live.alreadyRequested ?? 0 : 0;
  const requestedHours = c.requestedHours ?? r.totalHours ?? 0;
  const maxHours = c.maxAllowed ?? 0;
  const failedChecks =
    (c.onProbation ? 1 : 0) + (std + usedHours + requestedHours > maxHours ? 1 : 0) + (live && !live.costOk ? 1 : 0) + (live?.draftChanged ? 1 : 0);

  // the decision as steps: Requested -> the decision -> Settlement
  const asked = { state: 'done', title: 'Requested', who: r.advisor?.fullName, when: formatDate(r.submittedAt) };
  const decidedAs = { who: decidedByMe ? 'You' : r.decidedBy?.fullName, when: formatDate(r.decidedAt) };
  const steps = pending
    ? [
        asked,
        { state: 'now', title: isCoordinator ? 'Your decision' : "Coordinator's decision", note: isCoordinator ? 'Awaiting your decision' : 'Awaiting the Coordinator', warn: true },
        { state: 'idle', title: 'Settlement', note: 'After approval' },
      ]
    : r.status === 'rejected'
      ? [asked, { state: 'bad', title: 'Rejected', ...decidedAs }]
      : r.status === 'withdrawn'
        ? [asked, { state: 'idle', title: 'Withdrawn', when: formatDate(r.withdrawnAt) }]
        : [
            asked,
            { state: 'done', title: 'Approved', ...decidedAs },
            // a refund / cancellation by the Coordinator keeps the request's own status (paid / approved): say it first
            r.settlementStatus === 'Refunded'
              ? { state: 'done', title: 'Settlement', note: 'Refunded · hours revoked' }
              : r.settlementStatus === 'Cancelled'
                ? { state: 'done', title: 'Settlement', note: 'Charge cancelled · hours revoked' }
                : r.settlementStatus === 'Paid' || r.status === 'paid'
                  ? { state: 'done', title: 'Settlement', note: 'Paid' }
                  : r.settlementStatus === 'Deferred to Next Installment'
                    ? { state: 'done', title: 'Settlement', note: 'Added to the next installment' }
                    : { state: 'now', title: 'Settlement', note: r.settlementStatus ?? 'Awaiting payment choice', warn: true },
          ];

  let decision = null;
  if (pending && isCoordinator) {
    decision = (
      <DecisionBar
        note={note}
        onNote={(v) => {
          setNote(v);
          if (actionError) setActionError('');
          if (noteError) setNoteError('');
        }}
        required
        hint={
          <span className="m08-ehx-hint">
            {blocked && (
              <span className="m08-ehx-hint__blocked">
                <Icon name="alert" size={14} />
                Approval is blocked by the failed check above. Reject it with a reply instead.
              </span>
            )}
            <span>
              Reply to <b>{firstName}</b> · required
            </span>
          </span>
        }
        placeholder={`Explain your decision so the advisor can tell ${studentFirst}`}
        error={actionError}
        noteError={noteError}
      >
        <Button onClick={() => ask('reject')}>Reject</Button>
        <Button
          variant="primary"
          data-triage-approve
          disabled={blocked}
          title={blocked ? `Can't approve: ${live.problems[0]}` : undefined}
          onClick={() => ask('approve')}
        >
          Approve {r.totalHours} {r.totalHours === 1 ? 'hour' : 'hours'}
        </Button>
      </DecisionBar>
    );
  } else if (pending) {
    decision = (
      <DecisionBar hint="Waiting for the Coordinator's decision." error={actionError}>
        <Button variant="danger" icon="x" onClick={() => ask('withdraw')}>
          Withdraw request
        </Button>
      </DecisionBar>
    );
  }

  return (
    <>
      <TriageRefreshing active={q.refreshing}>
      <TriageDetail decision={decision}>
        <div className="m08-ehx">
          {/* Withdrawn: nothing to decide, so one quiet line instead of a decision */}
          {r.status === 'withdrawn' && (
            <div className="m08-eh-note">
              <span>
                Withdrawn on <strong>{formatDate(r.withdrawnAt)}</strong> · no action needed
              </span>
            </div>
          )}

          {/* the student: name, the decision, ID · major · semester on the same line, View profile at the right */}
          {s && (
            <RequestHeader
              name={s.fullName}
              status={
                ['Refunded', 'Cancelled'].includes(r.settlementStatus) ? (
                  <Badge tone="neutral">{r.settlementStatus}</Badge>
                ) : (
                  <Badge tone={DECISION_TONE[r.decision] ?? 'neutral'}>{r.decision}</Badge>
                )
              }
              profile={{ to: isCoordinator ? `/students/${s._id}` : `/advising-students/${s._id}`, state: backLink }}
              meta={[s.studentId && <span className="ot-mono">{s.studentId}</span>, s.major && majorLabel(s.major), s.currentSemester && `Semester ${s.currentSemester}`]}
            />
          )}

          <section className="m08-ehx__sec">
            <span className="m08-ehx__eyebrow">Cost breakdown</span>
            {!r.courses?.length ? (
              <span className="ot-muted">No courses recorded.</span>
            ) : (
              <table className="m08-ehx__table">
                <thead>
                  <tr>
                    <th>Course</th>
                    <th className="is-num">Hours</th>
                    <th className="is-num">Per hour</th>
                    <th className="is-num">Subtotal</th>
                  </tr>
                </thead>
                <tbody>
                  {r.courses.map((row) => (
                    <tr key={row.course?._id ?? row.course?.code}>
                      <td>
                        <span className="m08-ehx__course">
                          <b className="ot-mono">{row.course?.code ?? '—'}</b>
                          <span>{row.course?.name}</span>
                          <Badge tone={row.kind === 'repeated' ? 'warning' : 'info'}>{KIND_LABEL[row.kind] ?? row.kind}</Badge>
                        </span>
                      </td>
                      <td className="is-num">{row.creditHours}</td>
                      <td className="is-num">{money(row.pricePerHour)}</td>
                      <td className="is-num">
                        <b>{money(row.subtotal)}</b>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={2} />
                    <td className="is-num is-total-label">Total</td>
                    <td className="is-num is-total">
                      <b>{money(r.amount)}</b>
                    </td>
                  </tr>
                </tfoot>
              </table>
            )}
          </section>

          {/* Req 84: the eligibility checks, on every request whatever its status. Pending: checked now, with the
              student's other requests counted, exactly as the approval will check them (req 87). */}
          {(live || (r.checks && c.standardAllowance != null)) && (
            <section className="m08-ehx__sec">
              <span className="m08-ehx__eyebrow m08-ehx__eyebrow--row">
                Eligibility
                <span className={`m08-ehx__pill ${failedChecks ? 'is-bad' : 'is-ok'}`}>
                  <Icon name={failedChecks ? 'x' : 'check'} size={11} strokeWidth={3} />
                  {failedChecks ? `${failedChecks} ${failedChecks === 1 ? 'check' : 'checks'} failed` : 'All checks passed'}
                </span>
              </span>
              <div className="m08-eh-checks">
                <HourLimit standard={std} used={usedHours} requested={requestedHours} max={maxHours} />
                <Rule ok={!c.onProbation}>
                  <span>{c.onProbation ? 'On probation: extra hours are not allowed' : 'Not on probation'}</span>
                </Rule>
                <Rule ok>
                  <span>
                    {c.graduatingWithinYear
                      ? 'Graduating within one year, so up to 34 h in total'
                      : 'Not graduating within one year, so at most 3 h above the standard allowance'}
                  </span>
                </Rule>
                {live && !live.costOk && (
                  <Rule ok={false}>
                    <span>The itemized cost does not match the extra-hours prices (EGP 1,000 repeated, EGP 800 new per hour)</span>
                  </Rule>
                )}
                {live?.draftChanged && (
                  <Rule ok={false}>
                    <span>The draft changed: only {live.stillNeeded} h are beyond the allowance now</span>
                  </Rule>
                )}
              </div>
            </section>
          )}

          <section className="m08-ehx__sec is-last">
            <span className="m08-ehx__eyebrow">Decision</span>
            <Steps steps={steps} />
            {['approved', 'paid', 'rejected'].includes(r.status) && r.decisionNote && (
              <p className="m08-ehx-reply">
                <span>{isCoordinator ? `${decidedByMe ? 'Your reply' : 'Reply'} to ${firstName}` : `Reply from ${r.decidedBy?.fullName ?? 'the Coordinator'}`}</span>
                <q>{r.decisionNote}</q>
              </p>
            )}
          </section>
        </div>
      </TriageDetail>
      </TriageRefreshing>

      <DecisionConfirm
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        onConfirm={submit}
        loading={busy}
        tone={confirm === 'approve' ? 'primary' : 'danger'}
        title={confirm === 'approve' ? `Approve ${r.reference}?` : confirm === 'reject' ? `Reject ${r.reference}?` : `Withdraw ${r.reference}?`}
        confirmLabel={confirm === 'approve' ? 'Approve' : confirm === 'reject' ? 'Reject' : 'Withdraw'}
      >
        <p style={{ margin: 0 }}>
          {confirm === 'approve'
            ? `${r.student?.fullName ?? 'The student'} gets ${r.totalHours} extra ${r.totalHours === 1 ? 'hour' : 'hours'} and is asked to settle ${money(r.amount)}.`
            : confirm === 'reject'
              ? `${r.student?.fullName ?? 'The student'} does not get the extra hours.`
              : 'The Coordinator will no longer see this request as waiting.'}
        </p>
        {confirm !== 'withdraw' && (
          <p style={{ margin: 0 }} className="ot-muted">
            Your reply: "{note.trim()}"
          </p>
        )}
      </DecisionConfirm>
    </>
  );
}
