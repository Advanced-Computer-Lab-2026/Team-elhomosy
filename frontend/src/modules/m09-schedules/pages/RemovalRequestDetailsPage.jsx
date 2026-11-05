import { useEffect, useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { PageHeader, Card, CardHeader, KeyValue, StatusBadge, Badge, Note, Alert, Spinner } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { fetchRemovalRequest, formatDateTime, majorLabel, reasonTypeLabel, roleLabel } from '../removalRequests';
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
 * MODULE 9 (req 68): one mandatory-course removal request, opened from the Coordinator's list (reqs 65-67).
 * Shows the request (reason type, the Advisor's reason, term, submitted), the student, the course, the Advisor,
 * why the course is mandatory (from the student's academic record) and the decision once there is one.
 * Req 69 (approve / reject with a note) will add its buttons to the Decision card.
 */
export default function RemovalRequestDetailsPage() {
  const { id } = useParams();
  const location = useLocation();
  // The breadcrumb goes back to the list with the same search / filters / page it had when this request was opened.
  const LIST = { label: LIST_LABEL, to: `/removal-requests${location.state?.listSearch ?? ''}` };
  const [request, setRequest] = useState(null);
  const [error, setError] = useState('');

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
          <CardHeader title="Why it's mandatory" icon="info" />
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
              <Note>Failed and unattended courses are mandatory unless an approved removal applies.</Note>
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
              <Note>Waiting for the Coordinator's decision.</Note>
              {/* Req 69 (later PR): the Approve / Reject buttons and the response-note field go here. */}
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
