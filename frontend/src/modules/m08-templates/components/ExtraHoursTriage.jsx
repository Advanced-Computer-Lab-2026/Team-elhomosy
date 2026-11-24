import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Badge,
  Button,
  DataTable,
  DecisionBar,
  DecisionConfirm,
  DecisionSummary,
  Icon,
  NameCell,
  TriageDetail,
  TriageMessage,
  TriageSection,
  useToast,
} from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { useBackLink } from '../../../hooks/useCameFrom';
import { majorLabel } from '../../m05-advisors/utils';
import { useAuth } from '../../../context/AuthContext';
import '../../m05-advisors/slot-changes.css'; // the student card shared with the slot-change requests
import './extra-hours.css';
import { decideExtraHoursRequest, fetchExtraHoursRequest, withdrawExtraHoursRequest } from '../api';
import { DECISION_TONE, KIND_LABEL, SETTLEMENT_TONE, formatDate, money } from '../extraHours';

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
    <Rule ok>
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
    </Rule>
  );
}

/**
 * MODULE 8, one extra-hours request in the triage view (req 84): student, Advisor, courses and hours, the
 * eligibility checks, the itemized cost, the decision and the settlement.
 *  - Coordinator, pending: Approve / Reject with a required reply (req 87)
 *  - the Advisor who sent it, pending: Withdraw (req 96)
 */
export default function ExtraHoursTriage({ id, isCoordinator, onChanged }) {
  const toast = useToast();
  const { user } = useAuth();
  const [r, setR] = useState(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [confirm, setConfirm] = useState(null); // 'approve' | 'reject' | 'withdraw'
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const backLink = useBackLink('Extra hours'); // the student page's breadcrumb returns to this request

  useEffect(() => {
    let alive = true;
    fetchExtraHoursRequest(id)
      .then((res) => alive && setR(res))
      .catch((err) => alive && setError(errorMessage(err)));
    return () => {
      alive = false;
    };
  }, [id]);

  if (error || !r) return <TriageMessage error={error} />;

  const pending = r.status === 'pending';
  // Pending: the checks the approval would run NOW (req 87); decided: the snapshot saved when the request was sent
  const live = pending ? r.liveChecks : null;
  const c = live ?? r.checks ?? {};
  const blocked = Boolean(live?.problems?.length);
  const s = r.student;
  const firstName = r.advisor?.fullName ?? 'the Advisor';
  const decidedByMe = Boolean(r.decidedBy) && String(r.decidedBy._id) === String(user?._id);

  const ask = (kind) => {
    if (kind !== 'withdraw' && !note.trim()) {
      setActionError('Write a reply for the Advisor first. It is required for this decision.');
      return;
    }
    setActionError('');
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

  let decision = null;
  if (pending && isCoordinator) {
    decision = (
      <DecisionBar
        note={note}
        onNote={(v) => {
          setNote(v);
          if (actionError) setActionError('');
        }}
        required
        placeholder={`Reply to ${firstName} (required)`}
        error={actionError}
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
      <TriageDetail
        title={`${r.totalHours} Extra ${r.totalHours === 1 ? 'Hour' : 'Hours'} Request`}
        subtitle={[r.reference, r.advisor ? `sent by ${r.advisor.fullName}` : null, formatDate(r.submittedAt)].filter(Boolean).join(' · ')}
        status={<Badge tone={DECISION_TONE[r.decision] ?? 'neutral'}>{r.decision}</Badge>}
        decision={decision}
      >
        <div className="m08-eh" style={{ display: 'contents' }}>
        {/* Withdrawn: nothing to decide, so one quiet line instead of a decision */}
        {r.status === 'withdrawn' && (
          <div className="m08-eh-note">
            <span>
              Withdrawn on <strong>{formatDate(r.withdrawnAt)}</strong> · no action needed
            </span>
          </div>
        )}

        {/* the student: the same card as the slot-change and removal requests (its profile breadcrumb comes back here) */}
        {s && (
          <div className="m05-sc-student">
            <div className="m05-sc-student__row">
              <span className="m05-sc-student__text">
                <b>{s.fullName}</b>
                <span>
                  <span className="ot-mono">{s.studentId ?? '—'}</span>
                  {s.major ? ` · ${majorLabel(s.major)}` : ''}
                  {s.currentSemester ? ` · Semester ${s.currentSemester}` : ''}
                </span>
              </span>
              <Button
                size="sm"
                variant="ghost"
                as={Link}
                to={isCoordinator ? `/students/${s._id}` : `/advising-students/${s._id}`}
                state={backLink}
                iconRight="arrowRight"
                className="m05-sc-student__link"
              >
                View profile
              </Button>
            </div>
          </div>
        )}

        <TriageSection title="Courses and cost">
          {!r.courses?.length ? (
            <span className="ot-muted">No courses recorded.</span>
          ) : (
          <DataTable
            caption="Courses and cost"
            rows={r.courses ?? []}
            rowKey={(row) => row.course?._id ?? row.course?.code}
            columns={[
              { key: 'course', header: 'Course', render: (row) => <NameCell name={row.course?.code ?? '—'} sub={row.course?.name} /> },
              { key: 'kind', header: 'Type', render: (row) => <Badge tone={row.kind === 'repeated' ? 'warning' : 'info'}>{KIND_LABEL[row.kind] ?? row.kind}</Badge> },
              { key: 'hours', header: 'Hours', align: 'right', render: (row) => row.creditHours },
              { key: 'price', header: 'Per hour', align: 'right', render: (row) => money(row.pricePerHour) },
              { key: 'subtotal', header: 'Subtotal', align: 'right', render: (row) => money(row.subtotal) },
            ]}
          />
          )}
          <div className="ot-row" style={{ justifyContent: 'flex-end', fontSize: 15 }}>
            <span>
              {r.totalHours} extra {r.totalHours === 1 ? 'hour' : 'hours'} · <strong>Total {money(r.amount)}</strong>
            </span>
          </div>
        </TriageSection>

        {/* Req 84: the eligibility checks, on every request whatever its status. Pending: checked now, with the
            student's other requests counted, exactly as the approval will check them (req 87). */}
        {(live || (r.checks && c.standardAllowance != null)) && (
          <TriageSection title="Eligibility">
            <div className="m08-eh-checks">
              <HourLimit
                standard={c.standardAllowance ?? 0}
                used={live ? live.alreadyRequested ?? 0 : 0}
                requested={c.requestedHours ?? r.totalHours ?? 0}
                max={c.maxAllowed ?? 0}
              />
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
            {blocked && isCoordinator && (
              <p className="m08-eh-blocked">This request can't be approved now: {live.problems[0].charAt(0).toLowerCase() + live.problems[0].slice(1)}. Reject it with a reply instead.</p>
            )}
          </TriageSection>
        )}

        {/* Approved or rejected: the shared decision summary (the same as the graduation plans), settlement when approved */}
        {['approved', 'paid', 'rejected'].includes(r.status) && (
          <DecisionSummary
            approved={r.status !== 'rejected'}
            by={r.decidedBy?.fullName}
            byMe={decidedByMe}
            at={formatDate(r.decidedAt)}
            extra={
              r.status === 'rejected'
                ? []
                : [{ label: 'Settlement', value: <Badge tone={SETTLEMENT_TONE[r.settlementStatus] ?? 'warning'}>{r.settlementStatus ?? 'Awaiting Payment Choice'}</Badge> }]
            }
            // written from the reader's side: the Coordinator wrote it to the Advisor
            replyLabel={isCoordinator ? `Reply to ${firstName}` : `Reply from ${r.decidedBy?.fullName ?? 'the Coordinator'}`}
            reply={r.decisionNote}
          />
        )}
        </div>
      </TriageDetail>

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
