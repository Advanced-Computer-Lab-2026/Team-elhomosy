import { useEffect, useState } from 'react';
import {
  Badge,
  Button,
  DecisionBar,
  DecisionConfirm,
  KeyValue,
  Note,
  Quote,
  StatusBadge,
  TriageDetail,
  TriageMessage,
  TriageSection,
  useToast,
} from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { useAuth } from '../../../context/AuthContext';
import { fetchRemovalRequest, decideRemovalRequest, DECISION_NOTE_MAX, formatDateTime, majorLabel, reasonTypeLabel, roleLabel } from '../removalRequests';
import { scheduleStatusLabel } from '../advisingSchedules';

const RESULT_TONE = { failed: 'danger', unattended: 'warning' };

/**
 * MODULE 9 (reqs 68, 69): one mandatory-course removal request in the triage view.
 * The Advisor's reason, the student, the course, why it is mandatory (from the academic record) and the decision.
 * The Coordinator approves or rejects a pending one with a REQUIRED reply (req 69); an Advisor sees it read-only.
 */
export default function RemovalTriage({ id, onDecided }) {
  const canDecide = useAuth().user?.role === 'coordinator';
  const toast = useToast();
  const [request, setRequest] = useState(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [confirm, setConfirm] = useState(null); // 'Approved' | 'Rejected'
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');

  useEffect(() => {
    let alive = true;
    fetchRemovalRequest(id)
      .then(({ request: r }) => alive && setRequest(r))
      .catch((err) => alive && setError(errorMessage(err)));
    return () => {
      alive = false;
    };
  }, [id]);

  if (error || !request) return <TriageMessage error={error} />;

  const r = request;
  const s = r.student;
  const m = r.mandatory;
  const pending = r.status === 'Pending';

  const ask = (decision) => {
    if (!note.trim()) {
      setActionError('Write a reply for the Advisor first. It is required for this decision.');
      return;
    }
    setActionError('');
    setConfirm(decision);
  };

  const submit = async () => {
    setBusy(true);
    try {
      const { scheduleChange } = await decideRemovalRequest(r._id, confirm, note.trim());
      const removed = scheduleChange
        ? ` ${scheduleChange.courseCode} was removed from the student's ${scheduleStatusLabel(scheduleChange.removedFrom).toLowerCase()} schedule.`
        : '';
      toast(`Request ${confirm.toLowerCase()}.${removed}`);
      setConfirm(null);
      onDecided?.();
    } catch (err) {
      setActionError(errorMessage(err));
      setConfirm(null);
    } finally {
      setBusy(false);
    }
  };

  const decision =
    pending &&
    (canDecide ? (
      <DecisionBar
        note={note}
        onNote={(v) => {
          setNote(v);
          if (actionError) setActionError('');
        }}
        required
        maxLength={DECISION_NOTE_MAX}
        placeholder={`Reply to ${r.advisor?.fullName ?? 'the Advisor'} (required)`}
        error={actionError}
      >
        <Button onClick={() => ask('Rejected')}>Reject</Button>
        <Button variant="primary" data-triage-approve onClick={() => ask('Approved')}>
          Approve removal
        </Button>
      </DecisionBar>
    ) : (
      <DecisionBar hint="Waiting for the Coordinator's decision. You will be notified when it is made." />
    ));

  return (
    <>
      <TriageDetail
        crumb={`Removals / ${s?.fullName ?? 'Request'}`}
        title={`${r.course.code} removal`}
        subtitle={[r.course.name ?? 'Not in the catalogue', r.term?.name].filter(Boolean).join(' · ')}
        status={<StatusBadge status={r.status} />}
        decision={decision}
      >
        <Quote label={`${r.advisor?.fullName ?? "Advisor"}'s reason`} text={r.reason} emptyText="The Advisor did not give a reason." />

        <div className="ot-tri-panel ot-tri-facts">
          <KeyValue label="Reason type" value={reasonTypeLabel(r.reasonType)} />
          <KeyValue label="Course" value={<span><span className="ot-mono">{r.course.code}</span> · {r.course.creditHours ?? '—'} credit hours</span>} />
          <KeyValue label="Term" value={r.term?.name ?? '—'} />
          <KeyValue label="Sent" value={formatDateTime(r.createdAt)} />
        </div>

        <TriageSection
          title="Why it's mandatory"
          aside={
            r.status === 'Approved' ? (
              <Badge tone="success" dot={false}>
                Removed
              </Badge>
            ) : null
          }
        >
          {!m ? (
            <Note>The student's academic record could not be read.</Note>
          ) : m.isCandidate ? (
            <div className="ot-tri-panel ot-col">
              <div className="ot-tri-facts">
                <KeyValue
                  label="Latest attempt"
                  value={
                    <span>
                      <Badge tone={RESULT_TONE[m.result]} dot={false}>
                        {m.result === 'unattended' ? 'Unattended' : 'Failed'}
                      </Badge>{' '}
                      {m.whenLabel}
                    </span>
                  }
                />
                <KeyValue label="Attempts on record" value={m.attempts} />
              </div>
              <span className="ot-muted" style={{ fontSize: 13 }}>
                {r.status === 'Approved'
                  ? `This approved request removes ${r.course.code} from the mandatory list for ${r.term?.name ?? 'its term'}.`
                  : `Approving removes ${r.course.code} from the mandatory list for ${r.term?.name ?? 'this term'} and from the student's draft or ready-for-review schedule. Rejecting keeps it mandatory.`}
              </span>
            </div>
          ) : (
            <Note>Not currently a mandatory candidate: {m.explanation}</Note>
          )}
        </TriageSection>

        <TriageSection title="Student">
          <div className="ot-tri-panel ot-tri-facts">
            <KeyValue label="Name" value={s?.fullName ?? '—'} />
            <KeyValue label="Student ID" value={s ? <span className="ot-mono">{s.studentId}</span> : '—'} />
            <KeyValue label="Major · Semester" value={`${majorLabel(s?.major)} · ${s?.currentSemester ?? '—'}`} />
            <KeyValue label="Completed hours" value={s?.completedHours ?? '—'} />
            <KeyValue label="Advisor" value={r.advisor ? `${r.advisor.fullName}` : '—'} />
          </div>
        </TriageSection>

        {!pending && (
          <TriageSection title="Decision">
            <div className="ot-tri-panel ot-col">
              <div className="ot-tri-facts">
                <KeyValue label="Decided by" value={r.reviewedBy ? `${r.reviewedBy.fullName} (${roleLabel(r.reviewedBy.role)})` : '—'} />
                <KeyValue label="Decided at" value={formatDateTime(r.reviewedAt)} />
              </div>
              <Quote label="Coordinator's reply" text={r.coordinatorNotes} />
            </div>
          </TriageSection>
        )}
      </TriageDetail>

      <DecisionConfirm
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        onConfirm={submit}
        loading={busy}
        tone={confirm === 'Approved' ? 'primary' : 'danger'}
        title={confirm === 'Approved' ? `Approve removing ${r.course.code}?` : `Reject removing ${r.course.code}?`}
        confirmLabel={confirm === 'Approved' ? 'Approve removal' : 'Reject request'}
      >
        <p style={{ margin: 0 }}>
          {confirm === 'Approved'
            ? `${r.course.code} stops being mandatory for ${s?.fullName ?? 'the student'} this term and is taken out of their draft or ready-for-review schedule, if it is there.`
            : `${r.course.code} stays mandatory for ${s?.fullName ?? 'the student'}.`}
        </p>
        <p style={{ margin: 0 }} className="ot-muted">
          Your reply: "{note.trim()}"
        </p>
      </DecisionConfirm>
    </>
  );
}
