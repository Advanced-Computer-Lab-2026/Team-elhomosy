import { useEffect, useState } from 'react';
import {
  Badge,
  Button,
  DataTable,
  DecisionBar,
  DecisionConfirm,
  Icon,
  KeyValue,
  NameCell,
  Quote,
  TriageDetail,
  TriageMessage,
  TriageSection,
  useToast,
} from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { decideExtraHoursRequest, fetchExtraHoursRequest, withdrawExtraHoursRequest } from '../api';
import { DECISION_TONE, KIND_LABEL, SETTLEMENT_TONE, formatDate, money, settlementOptionLabel } from '../extraHours';

/** One eligibility check: a tick or a cross with its text. */
function Check({ ok, children }) {
  return (
    <li>
      <Icon name={ok ? 'check' : 'x'} size={16} className={ok ? 'is-ok' : 'is-bad'} />
      <span>{children}</span>
    </li>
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
  const [r, setR] = useState(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [confirm, setConfirm] = useState(null); // 'approve' | 'reject' | 'withdraw'
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');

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

  const c = r.checks ?? {};
  const pending = r.status === 'pending';
  const firstName = r.advisor?.fullName ?? 'the Advisor';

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
        <Button variant="primary" data-triage-approve onClick={() => ask('approve')}>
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
        crumb={`Extra hours / ${r.student?.fullName ?? 'Request'}`}
        title={`${r.totalHours} extra ${r.totalHours === 1 ? 'hour' : 'hours'} · ${money(r.amount)}`}
        subtitle={[r.reference, r.advisor ? `sent by ${r.advisor.fullName}` : null, formatDate(r.submittedAt)].filter(Boolean).join(' · ')}
        status={<Badge tone={DECISION_TONE[r.decision] ?? 'neutral'}>{r.decision}</Badge>}
        decision={decision}
      >
        <div className="ot-tri-panel ot-tri-facts">
          <KeyValue label="Student" value={r.student?.fullName ?? '—'} />
          <KeyValue label="Student ID" value={<span className="ot-mono">{r.student?.studentId ?? '—'}</span>} />
          <KeyValue label="Requested by" value={r.advisor?.fullName ?? '—'} />
        </div>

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

        {r.checks && c.standardAllowance != null && (
          <TriageSection title="Eligibility">
            <ul className="ot-tri-panel ot-tri-checks">
              <Check ok={!c.onProbation}>{c.onProbation ? 'On probation: extra hours are not allowed' : 'Not on probation'}</Check>
              <Check ok>{c.graduatingWithinYear ? 'Graduating within one year: up to 34 hours' : 'Not graduating within one year: at most 3 hours above the standard allowance'}</Check>
              <Check ok={(c.standardAllowance ?? 0) + (c.requestedHours ?? 0) <= (c.maxAllowed ?? 0)}>
                Standard allowance {c.standardAllowance} h + {c.requestedHours} h requested = {(c.standardAllowance ?? 0) + (c.requestedHours ?? 0)} h (most allowed {c.maxAllowed} h)
              </Check>
            </ul>
          </TriageSection>
        )}

        {!pending && (
          <TriageSection title={r.status === 'withdrawn' ? 'Withdrawn' : 'Decision and settlement'}>
            <div className="ot-tri-panel ot-col">
              <div className="ot-tri-facts">
                <KeyValue label={r.status === 'withdrawn' ? 'Withdrawn' : 'Decided'} value={formatDate(r.status === 'withdrawn' ? r.withdrawnAt : r.decidedAt)} />
                <KeyValue label="Settlement option" value={settlementOptionLabel(r.settlementOption)} />
                <KeyValue
                  label="Settlement status"
                  value={r.settlementStatus ? <Badge tone={SETTLEMENT_TONE[r.settlementStatus] ?? 'neutral'}>{r.settlementStatus}</Badge> : 'Not payable yet'}
                />
              </div>
              {r.status !== 'withdrawn' && <Quote label={`Reply${r.decidedBy ? ` from ${r.decidedBy.fullName}` : ''}`} text={r.decisionNote} />}
            </div>
          </TriageSection>
        )}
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
