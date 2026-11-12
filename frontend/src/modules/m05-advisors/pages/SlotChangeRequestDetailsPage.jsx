import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { PageHeader, Card, CardHeader, KeyValue, StatusBadge, Badge, Alert, Spinner, Button, Icon } from '../../../components/ui';
import { useAuth } from '../../../context/AuthContext';
import { errorMessage } from '../../../api/client';
import { fetchSlotChangeRequest } from '../api';
import SlotChangeReview from '../components/SlotChangeReview';
import { formatDateTime, majorLabel, slotStatusLabel, slotTypeLabel } from '../utils';
import '../slot-changes.css';

const LIST_LABEL = 'Slot-change requests';

/** One lecture / tutorial / lab group: its days, times, rooms and seats. `tone` = 'current' | 'new'. */
function SlotCard({ label, group, slotType, tone = 'current' }) {
  return (
    <div className={`m05-scr-slot${tone === 'new' ? ' m05-scr-slot--new' : ''}`}>
      <span className="m05-scr-slot__label">{label}</span>
      {!group || group.missing ? (
        <span className="ot-muted">This group is no longer part of the offering.</span>
      ) : (
        <>
          <span className="m05-scr-slot__title">
            {slotTypeLabel(group.type ?? slotType)} {group.groupNumber}
          </span>
          {group.sessions.map((s) => (
            <span key={`${s.day}-${s.startTime}`} className="m05-scr-slot__session">
              <span className="m05-scr-slot__day">{s.day.slice(0, 3)}</span>
              {s.startTime} – {s.endTime}
              <span className="ot-muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                <Icon name="pin" size={12} /> {s.room}
              </span>
            </span>
          ))}
          <span className="m05-scr-slot__seats">
            {group.assignedCount} of {group.maxCapacity} seats taken
          </span>
        </>
      )}
    </div>
  );
}

/**
 * MODULE 5 (req 46): one advising student's slot-change request, opened from the list (reqs 43-45).
 * Shows what the student asked to change (course, component and the current group's days, times and rooms), their
 * note, the student, and the outcome: the replacement group and response once reviewed, or when it was withdrawn.
 * Advisors can only open their own students' requests (the API answers "not found" otherwise).
 */
export default function SlotChangeRequestDetailsPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const location = useLocation();
  // The breadcrumb goes back to the list with the same search / filters it had when this request was opened.
  const LIST = { label: LIST_LABEL, to: `/slot-change-requests${location.state?.listSearch ?? ''}` };
  const [request, setRequest] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    setRequest(null);
    setError('');
    fetchSlotChangeRequest(id)
      .then(({ request: r }) => alive && setRequest(r))
      .catch((err) => alive && setError(errorMessage(err)));
    return () => {
      alive = false;
    };
  }, [id]);

  if (error) {
    return (
      <>
        <PageHeader title="Slot-change request" breadcrumbs={[LIST, { label: 'Request' }]} />
        <Alert tone="danger" title="Could not open this request">
          {error}
        </Alert>
      </>
    );
  }
  if (!request) return <Spinner />;

  const r = request;
  const s = r.student;
  const isCoordinator = user?.role === 'coordinator';
  const studentLink = s ? (isCoordinator ? `/students/${s._id}` : `/advising-students/${s._id}`) : null;
  const approved = r.status === 'approved';
  const reviewed = r.status === 'approved' || r.status === 'rejected';

  // Each fact appears once: status in the header, course in the title, student in the Student card,
  // reviewer and dates in the timeline.
  return (
    <>
      <PageHeader
        title={`${slotTypeLabel(r.slotType)} change · ${r.course?.code ?? ''}`}
        subtitle={[r.course?.name, r.term?.name].filter(Boolean).join(' · ')}
        breadcrumbs={[LIST, { label: s?.fullName ?? 'Request' }]}
        actions={<StatusBadge status={slotStatusLabel(r.status)} />}
      />

      {/* Two aligned rows: Requested change | Student, then Response | Timeline (the left card spans both rows
          when there is no response yet, so both columns always end at the same line). */}
      <div className={`m05-scr-grid${reviewed ? '' : ' m05-scr-grid--no-response'}`}>
        <Card className="m05-scr-area-change">
          <CardHeader title="Requested change" icon="swap" />
          <div className="ot-col" style={{ gap: 'var(--space-4)' }}>
            {approved ? (
              <div className="m05-scr-change">
                <SlotCard label="Previous slot" group={r.currentGroup} slotType={r.slotType} />
                <span className="m05-scr-change__arrow" aria-hidden="true">
                  <Icon name="arrowRight" size={20} />
                </span>
                <SlotCard label="New slot" group={r.replacementGroup} slotType={r.slotType} tone="new" />
              </div>
            ) : (
              <SlotCard label="Current slot" group={r.currentGroup} slotType={r.slotType} />
            )}

            {r.instructors?.length > 0 && <KeyValue label="Instructors" value={r.instructors.join(', ')} />}

            <div className="ot-col" style={{ gap: 'var(--space-2)' }}>
              <span className="m05-scr-slot__label">Student's note</span>
              <p className={`m05-scr-note${r.note ? '' : ' m05-scr-note--empty'}`}>{r.note || 'The student did not add a note.'}</p>
            </div>
          </div>
        </Card>

        <Card className="m05-scr-area-student">
          <CardHeader
            title="Student"
            icon="user"
            action={
              studentLink && (
                <Button size="sm" as={Link} to={studentLink} iconRight="arrowRight">
                  View
                </Button>
              )
            }
          />
          <div className="ot-grid ot-grid--2">
            <KeyValue label="Name" value={s?.fullName} />
            <KeyValue label="Student ID" value={<span className="ot-mono">{s?.studentId}</span>} />
            <KeyValue label="Major · Semester" value={s ? `${majorLabel(s.major)} · ${s.currentSemester}` : '—'} />
            <KeyValue
              label="Advisor"
              value={r.advisor ? `${r.advisor.fullName}${r.advisor._id === user?._id ? ' (you)' : ''}` : <Badge tone="warning">Unassigned</Badge>}
            />
          </div>
          <KeyValue label="Workflow status" value={r.studentWorkflow?.status ? <StatusBadge status={r.studentWorkflow.status} /> : '—'} />
        </Card>

        {reviewed && (
          <Card className="m05-scr-area-response">
            <CardHeader title="Response" icon="checkCircle" />
            <p className={`m05-scr-note${r.responseNote ? '' : ' m05-scr-note--empty'}`}>{r.responseNote || 'No response note.'}</p>
          </Card>
        )}

        <Card className="m05-scr-area-timeline">
          <CardHeader title="Timeline" icon="clock" />
          <ol className="m05-scr-timeline">
            <li>
              <span className="m05-scr-timeline__dot m05-scr-timeline__dot--done" />
              <span>
                <span className="m05-scr-timeline__title">Submitted by the student</span>
                <br />
                <span className="m05-scr-timeline__meta">{formatDateTime(r.createdAt)}</span>
              </span>
            </li>
            {r.status === 'pending' && (
              <li>
                <span className="m05-scr-timeline__dot" />
                <span>
                  <span className="m05-scr-timeline__title">Waiting for review</span>
                  <br />
                  <span className="m05-scr-timeline__meta">The student's schedule stays in review until this request is answered.</span>
                </span>
              </li>
            )}
            {reviewed && (
              <li>
                <span className="m05-scr-timeline__dot m05-scr-timeline__dot--done" />
                <span>
                  <span className="m05-scr-timeline__title">
                    {approved ? 'Approved' : 'Rejected'}
                    {r.reviewedBy ? ` by ${r.reviewedBy.fullName}${r.reviewedBy.role === 'coordinator' ? ' (Coordinator)' : ''}` : ''}
                  </span>
                  <br />
                  <span className="m05-scr-timeline__meta">{formatDateTime(r.reviewedAt)}</span>
                </span>
              </li>
            )}
            {r.status === 'withdrawn' && (
              <li>
                <span className="m05-scr-timeline__dot m05-scr-timeline__dot--done" />
                <span>
                  <span className="m05-scr-timeline__title">Withdrawn by the student</span>
                  <br />
                  <span className="m05-scr-timeline__meta">{formatDateTime(r.withdrawnAt)}</span>
                </span>
              </li>
            )}
          </ol>
        </Card>
      </div>

      {/* Reqs 47-48: only a pending request can be compared and answered. After the decision the page shows the
          answer in the cards above (Response + Timeline) and this panel goes away. */}
      {r.status === 'pending' && <SlotChangeReview request={r} onDecided={setRequest} />}
    </>
  );
}
