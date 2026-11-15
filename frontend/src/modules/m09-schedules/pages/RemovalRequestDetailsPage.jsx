import { useEffect, useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { PageHeader, Card, CardHeader, KeyValue, StatusBadge, Badge, Note, Alert, Spinner, Button, Modal, TextField, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { useAuth } from '../../../context/AuthContext';
import {
  fetchRemovalRequest,
  decideRemovalRequest,
  DECISION_NOTE_MAX,
  formatDateTime,
  majorLabel,
  reasonTypeLabel,
  roleLabel,
} from '../removalRequests';
import { scheduleStatusLabel } from '../advisingSchedules';
import '../removal-requests.css';

const LIST_LABEL = 'Removal requests';
const RESULT_TONE = { failed: 'danger', unattended: 'warning' }; // same tones as Module 10's mandatory candidates

/** A block of free text with a label; shows `emptyText` in muted italics when there is none. */
function TextBlock({ label, text, emptyText }) {
  return (
    <div className="ot-col" style={{ gap: 'var(--space-2)' }}>
      <span className="m09-rr-label">{label}</span>
      <p className={`m09-rr-text${text ? '' : ' m09-rr-text--empty'}`}>{text || emptyText}</p>
    </div>
  );
}

/**
 * MODULE 9 (reqs 68, 69): one mandatory-course removal request, opened from the Coordinator's list (reqs 65-67).
 * Shows the request (reason type, the Advisor's reason, term, submitted), the student, the course, the Advisor,
 * why the course is mandatory (from the student's academic record) and the decision. While it is pending, the
 * Coordinator approves or rejects it with a required response note (req 69).
 */
export default function RemovalRequestDetailsPage() {
  const canDecide = useAuth().user?.role === 'coordinator';
  const { id } = useParams();
  const location = useLocation();
  const toast = useToast();
  // The breadcrumb goes back to the list with the same search / filters / page it had when this request was opened.
  const LIST = { label: LIST_LABEL, to: `/removal-requests${location.state?.listSearch ?? ''}` };
  const [request, setRequest] = useState(null);
  const [error, setError] = useState('');
  // Req 69: the decision being written ('Approved' | 'Rejected'), its note, and the request's state.
  const [decision, setDecision] = useState(null);
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');

  const openDecision = (value) => {
    setDecision(value);
    setNote('');
    setNoteError('');
    setActionError('');
  };
  const submitDecision = async () => {
    if (!note.trim()) {
      setNoteError('Write a response note for the Advisor');
      return;
    }
    setBusy(true);
    try {
      const { request: fresh, scheduleChange } = await decideRemovalRequest(request._id, decision, note.trim());
      setRequest(fresh);
      const removed = scheduleChange
        ? ` ${scheduleChange.courseCode} was removed from the student's ${scheduleStatusLabel(scheduleChange.removedFrom).toLowerCase()} schedule.`
        : '';
      toast(`Request ${decision.toLowerCase()}.${removed}`);
      setDecision(null);
    } catch (err) {
      setActionError(errorMessage(err));
      setDecision(null);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    let alive = true;
    setRequest(null);
    setError('');
    fetchRemovalRequest(id)
      .then(({ request: r }) => alive && setRequest(r))
      .catch((err) => alive && setError(errorMessage(err)));
    return () => {
      alive = false;
    };
  }, [id]);

  if (error) {
    return (
      <>
        <PageHeader title="Removal request" breadcrumbs={[LIST, { label: 'Request' }]} />
        <Alert tone="danger" title="Could not open this request">
          {error}
        </Alert>
      </>
    );
  }
  if (!request) return <Spinner />;

  const r = request;
  const s = r.student;
  const m = r.mandatory;
  const decided = r.status !== 'Pending';

  return (
    <>
      <PageHeader
        title={`${r.course.code} removal request`}
        subtitle={[r.course.name, r.term?.name].filter(Boolean).join(' · ')}
        breadcrumbs={[LIST, { label: s?.fullName ?? 'Request' }]}
        actions={<StatusBadge status={r.status} />}
      />

      <div className="m09-rr-grid">
        <Card className="m09-rr-wide">
          <CardHeader title="Request" icon="file" />
          <div className="ot-col" style={{ gap: 'var(--space-4)' }}>
            <div className="ot-grid ot-grid--2">
              <KeyValue label="Reason type" value={reasonTypeLabel(r.reasonType)} />
              <KeyValue label="Term" value={r.term?.name ?? '—'} />
              <KeyValue label="Submitted" value={formatDateTime(r.createdAt)} />
              <KeyValue label="Status" value={<StatusBadge status={r.status} />} />
            </div>
            <TextBlock label="Advisor's reason" text={r.reason} emptyText="The Advisor did not give a reason." />
          </div>
        </Card>

        <Card>
          <CardHeader title="Student" icon="user" />
          <div className="ot-grid ot-grid--2">
            <KeyValue label="Name" value={s?.fullName ?? '—'} />
            <KeyValue label="Student ID" value={s ? <span className="ot-mono">{s.studentId}</span> : '—'} />
            <KeyValue label="Major" value={majorLabel(s?.major)} />
            <KeyValue label="Semester" value={s?.currentSemester ?? '—'} />
            <KeyValue label="Completed hours" value={s?.completedHours ?? '—'} />
          </div>
        </Card>

        <Card>
          <CardHeader title="Course" icon="book" />
          <div className="ot-grid ot-grid--2">
            <KeyValue label="Code" value={<span className="ot-mono">{r.course.code}</span>} />
            <KeyValue label="Credit hours" value={r.course.creditHours ?? '—'} />
            <KeyValue label="Name" value={r.course.name ?? 'Not in the catalogue'} />
          </div>
        </Card>

        <Card>
          <CardHeader title="Advisor" icon="users" />
          <div className="ot-grid ot-grid--2">
            <KeyValue label="Name" value={r.advisor?.fullName ?? '—'} />
            <KeyValue label="Email" value={r.advisor?.email ?? '—'} />
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Why it's mandatory"
            icon="info"
            // Req 69: once approved the course is no longer mandatory this term; the record below still explains why it was.
            action={
              r.status === 'Approved' ? (
                <Badge tone="success" dot={false}>
                  Removed (approved)
                </Badge>
              ) : null
            }
          />
          {!m ? (
            <Note>The student's academic record could not be read.</Note>
          ) : m.isCandidate ? (
            <div className="ot-col">
              <div className="ot-grid ot-grid--2">
                <KeyValue
                  label="Latest attempt"
                  value={
                    <span>
                      <Badge tone={RESULT_TONE[m.result]} dot={false}>
                        {m.result === 'unattended' ? 'Unattended' : 'Failed'}
                      </Badge>{' '}
                      – {m.whenLabel}
                    </span>
                  }
                />
                <KeyValue label="Attempts on record" value={m.attempts} />
              </div>
              <Note>
                {r.status === 'Approved'
                  ? `This approved request removes ${r.course.code} from the mandatory list for ${r.term?.name ?? 'its term'}.`
                  : 'Failed and unattended courses are mandatory unless an approved removal applies.'}
              </Note>
            </div>
          ) : (
            <Alert tone="warning" title="Not currently a mandatory candidate">
              {m.explanation}
            </Alert>
          )}
        </Card>

        <Card className="m09-rr-wide">
          <CardHeader title="Decision" icon="checkCircle" />
          {decided ? (
            <div className="ot-col" style={{ gap: 'var(--space-4)' }}>
              <div className="ot-grid ot-grid--2">
                <KeyValue
                  label="Reviewed by"
                  value={r.reviewedBy ? `${r.reviewedBy.fullName} (${roleLabel(r.reviewedBy.role)})` : '—'}
                />
                <KeyValue label="Reviewed at" value={formatDateTime(r.reviewedAt)} />
              </div>
              <TextBlock label="Coordinator's note" text={r.coordinatorNotes} emptyText="No note was added." />
            </div>
          ) : (
            <div className="ot-col">
              <Note>
                Waiting for the Coordinator's decision. Approving removes {r.course.code} from the mandatory list for{' '}
                {r.term?.name ?? 'this term'} and from the student's draft or ready-for-review schedule; rejecting keeps it
                mandatory.
              </Note>
              {actionError && (
                <Alert tone="danger" title="The decision was not saved">
                  {actionError}
                </Alert>
              )}
              {/* Req 69: one primary action per card (Approve); Reject is the secondary one. Coordinator only. */}
              {canDecide && <div className="ot-row" style={{ gap: 'var(--space-2)' }}>
                <Button variant="primary" icon="check" onClick={() => openDecision('Approved')}>
                  Approve removal
                </Button>
                <Button icon="x" onClick={() => openDecision('Rejected')}>
                  Reject
                </Button>
              </div>}
            </div>
          )}
        </Card>
      </div>

      <Modal
        open={decision !== null}
        onClose={() => !busy && setDecision(null)}
        title={decision === 'Approved' ? `Approve removing ${r.course.code}?` : `Reject removing ${r.course.code}?`}
        description={
          decision === 'Approved'
            ? `${r.course.code} stops being mandatory for ${s?.fullName ?? 'the student'} this term and is taken out of their draft or ready-for-review schedule, if it is there.`
            : `${r.course.code} stays mandatory for ${s?.fullName ?? 'the student'}.`
        }
        icon={decision === 'Approved' ? 'check' : 'x'}
        width={480}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDecision(null)} disabled={busy}>
              Cancel
            </Button>
            <Button variant="primary" icon={decision === 'Approved' ? 'check' : 'x'} loading={busy} onClick={submitDecision}>
              {decision === 'Approved' ? 'Approve removal' : 'Reject request'}
            </Button>
          </>
        }
      >
        <TextField
          label="Response note"
          placeholder={decision === 'Approved' ? 'e.g. Approved: more than 157 hours completed' : 'e.g. The student is not eligible for a second makeup'}
          value={note}
          maxLength={DECISION_NOTE_MAX}
          onChange={(e) => {
            setNote(e.target.value);
            if (noteError) setNoteError('');
          }}
          error={noteError}
          hint="Required. The Advisor sees it with the decision."
          autoFocus
        />
      </Modal>
    </>
  );
}
