import { useState } from 'react';
import { Alert, Badge, Button, DataTable, Icon, KeyValue, Modal, NameCell, TextField } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { DECISION_TONE, KIND_LABEL, SETTLEMENT_TONE, formatDate, money, settlementOptionLabel } from '../extraHours';

/** One eligibility check as a tick or a cross with its text. */
function Check({ ok, children }) {
  return (
    <div className="ot-row" style={{ gap: 'var(--space-2)', flexWrap: 'nowrap', fontSize: 14 }}>
      <Icon name={ok ? 'check' : 'x'} size={16} color={ok ? 'var(--success)' : 'var(--danger)'} />
      <span>{children}</span>
    </div>
  );
}

/**
 * The details of one extra-hours request (req 84): student, Advisor, courses and hours, eligibility checks, itemized
 * cost, decision and settlement. `canDecide` (Coordinator, pending) shows Approve / Reject with a response note (req 87);
 * `canWithdraw` (the Advisor who sent it, pending) shows Withdraw (req 96).
 */
export default function ExtraHoursDetailsModal({ request: r, onClose, canDecide = false, onDecide, canWithdraw = false, onWithdraw }) {
  const [deciding, setDeciding] = useState(null); // 'approve' | 'reject'
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (fn) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      setDeciding(null);
      setNote('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const close = () => {
    setDeciding(null);
    setNote('');
    setError('');
    onClose();
  };

  if (!r) return <Modal open={false} onClose={close} />;
  const c = r.checks ?? {};
  const pending = r.status === 'pending';

  const footer = pending && (canDecide || canWithdraw) && (
    <>
      {canWithdraw && (
        <Button variant="danger" icon="x" loading={busy} onClick={() => run(onWithdraw)}>
          Withdraw request
        </Button>
      )}
      {canDecide && !deciding && (
        <>
          <Button variant="danger" icon="x" onClick={() => setDeciding('reject')}>
            Reject
          </Button>
          <Button variant="primary" icon="check" onClick={() => setDeciding('approve')}>
            Approve
          </Button>
        </>
      )}
      {canDecide && deciding && (
        <>
          <Button variant="ghost" onClick={() => setDeciding(null)}>
            Back
          </Button>
          <Button
            variant={deciding === 'approve' ? 'primary' : 'danger'}
            icon={deciding === 'approve' ? 'check' : 'x'}
            loading={busy}
            disabled={!note.trim()}
            onClick={() => run(() => onDecide(deciding, note.trim()))}
          >
            {deciding === 'approve' ? 'Confirm approval' : 'Confirm rejection'}
          </Button>
        </>
      )}
    </>
  );

  return (
    <Modal
      open
      onClose={close}
      icon="file"
      title={`Extra-hours request ${r.reference ?? ''}`}
      description={`${r.student?.fullName ?? 'Student'} · sent ${formatDate(r.submittedAt)}`}
      width={760}
      footer={footer || undefined}
    >
      <div className="ot-col" style={{ gap: 'var(--space-4)' }}>
        <div className="ot-grid ot-grid--3">
          <KeyValue label="Student" icon="user" value={r.student ? `${r.student.fullName} (${r.student.studentId})` : '—'} />
          <KeyValue label="Requested by" icon="users" value={r.advisor?.fullName ?? '—'} />
          <KeyValue label="Decision" value={<Badge tone={DECISION_TONE[r.decision] ?? 'neutral'}>{r.decision}</Badge>} />
        </div>

        <DataTable
          caption="Courses and cost"
          rows={r.courses}
          rowKey={(row) => row.course?._id ?? row.course?.code}
          columns={[
            { key: 'course', header: 'Course', render: (row) => <NameCell name={row.course?.code ?? '—'} sub={row.course?.name} /> },
            { key: 'kind', header: 'Type', render: (row) => <Badge tone={row.kind === 'repeated' ? 'warning' : 'info'}>{KIND_LABEL[row.kind] ?? row.kind}</Badge> },
            { key: 'hours', header: 'Hours', align: 'right', render: (row) => row.creditHours },
            { key: 'price', header: 'Price / hour', align: 'right', render: (row) => money(row.pricePerHour) },
            { key: 'subtotal', header: 'Subtotal', align: 'right', render: (row) => money(row.subtotal) },
          ]}
        />
        <div className="ot-row" style={{ justifyContent: 'flex-end', fontSize: 15 }}>
          <span>
            {r.totalHours} extra {r.totalHours === 1 ? 'hour' : 'hours'} · <strong>Total {money(r.amount)}</strong>
          </span>
        </div>

        {r.checks && (
          <div className="ot-col" style={{ gap: 'var(--space-2)' }}>
            <span className="ot-muted" style={{ fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.04em' }}>Eligibility checks</span>
            <Check ok={!c.onProbation}>{c.onProbation ? 'On probation: extra hours are not allowed' : 'Not on probation'}</Check>
            <Check ok>{c.graduatingWithinYear ? 'Graduating within one year: up to 34 hours' : 'Not graduating within one year: at most 3 hours above the standard allowance'}</Check>
            <Check ok={(c.standardAllowance ?? 0) + (c.requestedHours ?? 0) <= (c.maxAllowed ?? 0)}>
              Standard allowance {c.standardAllowance} h + {c.requestedHours} h requested = {(c.standardAllowance ?? 0) + (c.requestedHours ?? 0)} h (most allowed {c.maxAllowed} h)
            </Check>
          </div>
        )}

        <div className="ot-grid ot-grid--3">
          <KeyValue label="Settlement option" value={settlementOptionLabel(r.settlementOption)} />
          <KeyValue
            label="Settlement status"
            value={r.settlementStatus ? <Badge tone={SETTLEMENT_TONE[r.settlementStatus] ?? 'neutral'}>{r.settlementStatus}</Badge> : 'Not payable yet'}
          />
          <KeyValue label={r.status === 'withdrawn' ? 'Withdrawn' : 'Decided'} value={formatDate(r.status === 'withdrawn' ? r.withdrawnAt : r.decidedAt)} />
        </div>
        {r.decisionNote && (
          <div className="ot-col" style={{ gap: 4 }}>
            <span className="ot-muted" style={{ fontSize: 12, fontWeight: 600 }}>
              Response note{r.decidedBy ? ` from ${r.decidedBy.fullName}` : ''}
            </span>
            <span style={{ fontSize: 14, whiteSpace: 'pre-wrap' }}>{r.decisionNote}</span>
          </div>
        )}

        {deciding && (
          <TextField
            label={deciding === 'approve' ? 'Response note (approval)' : 'Response note (reason for rejecting)'}
            value={note}
            maxLength={1000}
            autoFocus
            placeholder={deciding === 'approve' ? 'e.g. Approved: the student graduates this year.' : 'e.g. The student is on probation.'}
            onChange={(e) => setNote(e.target.value)}
          />
        )}
        {error && <Alert tone="danger">{error}</Alert>}
      </div>
    </Modal>
  );
}
