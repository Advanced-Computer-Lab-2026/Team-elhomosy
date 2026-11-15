import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Alert, Badge, Button, ConfirmDialog, DataTable, Facts, Icon, NameCell, PageHeader, Section, SegmentedControl, Spinner, TextField, useToast } from '../../../components/ui';
import { useAuth } from '../../../context/AuthContext';
import { errorMessage } from '../../../api/client';
import { decideExtraHoursRequest, fetchExtraHoursRequest, withdrawExtraHoursRequest } from '../api';
import { DECISION_TONE, KIND_LABEL, SETTLEMENT_TONE, formatDate, money, settlementOptionLabel } from '../extraHours';

/** One eligibility check as a tick or a cross with its text. */
function Check({ ok, children }) {
  return (
    <li className="ot-row ot-gap-2 ot-nowrap-row">
      <Icon name={ok ? 'check' : 'x'} size={16} color={ok ? 'var(--success)' : 'var(--danger)'} />
      <span>{children}</span>
    </li>
  );
}

/**
 * One extra-hours request (req 84): student, Advisor, courses and cost, eligibility checks, decision and settlement.
 * Coordinator, pending: decide with a required response note (req 87).
 * The Advisor who sent it, pending: withdraw (req 96).
 */
export default function ExtraHoursRequestPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const isCoordinator = user?.role === 'coordinator';
  const toast = useToast();
  const navigate = useNavigate();
  const [r, setR] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [decision, setDecision] = useState('approve');
  const [note, setNote] = useState('');
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(
    () =>
      fetchExtraHoursRequest(id)
        .then(setR)
        .catch((err) => setLoadError(errorMessage(err))),
    [id]
  );
  useEffect(() => {
    load();
  }, [load]);

  const crumbs = [{ label: 'Extra-hours requests', to: '/extra-hours-requests' }, { label: r?.reference ?? 'Request' }];
  if (!r)
    return (
      <>
        <PageHeader title="Extra-hours request" breadcrumbs={crumbs} />
        {loadError ? <Alert tone="danger" title="Could not load this request">{loadError} Go back to the list and try again.</Alert> : <Spinner />}
      </>
    );

  const c = r.checks ?? {};
  const pending = r.status === 'pending';

  const decide = async () => {
    setBusy(true);
    setError('');
    try {
      const fresh = await decideExtraHoursRequest(r._id, decision, note.trim());
      toast(`${fresh.reference} ${decision === 'approve' ? 'approved' : 'rejected'}`);
      setR(fresh);
      setNote('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const withdraw = async () => {
    setBusy(true);
    setError('');
    try {
      const fresh = await withdrawExtraHoursRequest(r._id);
      toast(`${fresh.reference} withdrawn`);
      navigate('/extra-hours-requests');
    } catch (err) {
      setError(errorMessage(err));
      setConfirmWithdraw(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title={`Request ${r.reference ?? ''}`}
        subtitle={`${r.student?.fullName ?? 'Student'}, sent ${formatDate(r.submittedAt)}`}
        breadcrumbs={crumbs}
        actions={
          <>
            <Badge tone={DECISION_TONE[r.decision] ?? 'neutral'}>{r.decision}</Badge>
            {pending && !isCoordinator && (
              <Button variant="danger" icon="x" onClick={() => setConfirmWithdraw(true)}>
                Withdraw request
              </Button>
            )}
          </>
        }
      />

      {error && <Alert tone="danger">{error}</Alert>}

      <div className="ot-grid ot-grid--3 ot-gap-6 ot-start">
        <div className="ot-col ot-gap-5 ot-span-2">
          <Section title="Courses and cost">
            <DataTable
              caption="Courses and cost"
              rows={r.courses}
              rowKey={(row) => row.course?._id ?? row.course?.code}
              columns={[
                { key: 'course', header: 'Course', render: (row) => <NameCell name={row.course?.code ?? '—'} sub={row.course?.name} /> },
                { key: 'kind', header: 'Type', render: (row) => <Badge tone={row.kind === 'repeated' ? 'warning' : 'info'}>{KIND_LABEL[row.kind] ?? row.kind}</Badge> },
                { key: 'hours', header: 'Hours', align: 'right', render: (row) => row.creditHours },
                { key: 'subtotal', header: 'Subtotal', align: 'right', render: (row) => money(row.subtotal) },
              ]}
            />
            <div className="ot-row ot-end">
              <span>
                {r.totalHours} extra {r.totalHours === 1 ? 'hour' : 'hours'}, <strong>total {money(r.amount)}</strong>
              </span>
            </div>
          </Section>

          {r.checks && (
            <Section title="Eligibility checks">
              <ul className="ot-col ot-gap-2 ot-list-reset">
                <Check ok={!c.onProbation}>{c.onProbation ? 'On probation: extra hours are not allowed' : 'Not on probation'}</Check>
                <Check ok>{c.graduatingWithinYear ? 'Graduating within one year: up to 34 hours' : 'Not graduating within one year: at most 3 hours above the allowance'}</Check>
                <Check ok={(c.standardAllowance ?? 0) + (c.requestedHours ?? 0) <= (c.maxAllowed ?? 0)}>
                  Allowance {c.standardAllowance} h + {c.requestedHours} h requested = {(c.standardAllowance ?? 0) + (c.requestedHours ?? 0)} h (most allowed {c.maxAllowed} h)
                </Check>
              </ul>
            </Section>
          )}

          {/* Req 87: the Coordinator's decision, with a required note */}
          {pending && isCoordinator && (
            <Section title="Your decision">
              <SegmentedControl
                label="Decision"
                options={[
                  { value: 'approve', label: 'Approve', icon: 'check' },
                  { value: 'reject', label: 'Reject', icon: 'x' },
                ]}
                value={decision}
                onChange={setDecision}
              />
              <TextField
                label={decision === 'approve' ? 'Response note' : 'Reason for rejecting'}
                value={note}
                maxLength={1000}
                placeholder={decision === 'approve' ? 'e.g. Approved: the student graduates this year.' : 'e.g. The student is on probation.'}
                hint="The advisor and the student see this note."
                onChange={(e) => setNote(e.target.value)}
              />
              <div className="ot-row">
                <Button variant={decision === 'approve' ? 'primary' : 'danger'} icon={decision === 'approve' ? 'check' : 'x'} loading={busy} disabled={!note.trim()} onClick={decide}>
                  {decision === 'approve' ? 'Approve request' : 'Reject request'}
                </Button>
              </div>
            </Section>
          )}
        </div>

        <aside className="ot-col">
          <Facts
            rows={[
              { label: 'Student', value: r.student ? `${r.student.fullName} (${r.student.studentId})` : '—' },
              { label: 'Requested by', value: r.advisor?.fullName ?? '—' },
              { label: 'Settlement option', value: settlementOptionLabel(r.settlementOption) },
              {
                label: 'Settlement status',
                value: r.settlementStatus ? <Badge tone={SETTLEMENT_TONE[r.settlementStatus] ?? 'neutral'}>{r.settlementStatus}</Badge> : 'Not payable yet',
              },
              { label: r.status === 'withdrawn' ? 'Withdrawn' : 'Decided', value: formatDate(r.status === 'withdrawn' ? r.withdrawnAt : r.decidedAt) },
            ]}
          />
          {r.decisionNote && (
            <div className="ot-stack">
              <span className="ot-muted ot-text-xs ot-semibold">Response note{r.decidedBy ? ` from ${r.decidedBy.fullName}` : ''}</span>
              <span className="ot-prewrap">{r.decisionNote}</span>
            </div>
          )}
        </aside>
      </div>

      <ConfirmDialog open={confirmWithdraw} onClose={() => setConfirmWithdraw(false)} onConfirm={withdraw} loading={busy} title={`Withdraw ${r.reference}?`} confirmLabel="Withdraw">
        The coordinator will no longer see it.
      </ConfirmDialog>
    </>
  );
}
