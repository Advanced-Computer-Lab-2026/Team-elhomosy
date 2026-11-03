import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { PageHeader, Card, CardHeader, KeyValue, StatusBadge, Badge, Tag, Alert, Spinner, Button, Icon } from '../../../components/ui';
import { useAuth } from '../../../context/AuthContext';
import { errorMessage } from '../../../api/client';
import { fetchSlotChangeRequest } from '../api';
import { formatDateTime, majorLabel, slotStatusLabel, slotTypeLabel } from '../utils';
import '../slot-changes.css';

const LIST_LABEL = 'Slot-change requests';
const SCHEDULE_STATUS = { draft: 'Draft', ready_for_review: 'Ready for Student Review', processed: 'Processed' };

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

  return (
    <>
      <PageHeader
        title={`${slotTypeLabel(r.slotType)} change · ${r.course?.code ?? ''}`}
        subtitle={`${s?.fullName ?? 'Unknown student'} · ${s?.studentId ?? ''}${r.term ? ` · ${r.term.name}` : ''}`}
        breadcrumbs={[LIST, { label: `${s?.studentId ?? 'Request'} · ${r.course?.code ?? ''}` }]}
        actions={<StatusBadge status={slotStatusLabel(r.status)} />}
      />

      <div className="m05-scr-grid">
        <div className="ot-col" style={{ gap: 'var(--space-3)' }}>
          <Card>
            <CardHeader title="Requested change" icon="swap" />
            <div className="ot-col" style={{ gap: 'var(--space-4)' }}>
              <div className="ot-grid ot-grid--3">
                <KeyValue
                  label="Course"
                  value={
                    <span>
                      <span className="ot-mono">{r.course?.code}</span> {r.course?.name}
                    </span>
                  }
                />
                <KeyValue label="Component" value={<Tag>{slotTypeLabel(r.slotType)}</Tag>} />
                <KeyValue label="Instructors" value={r.instructors?.length ? r.instructors.join(', ') : '—'} />
              </div>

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

              <div className="ot-col" style={{ gap: 'var(--space-2)' }}>
                <span className="m05-scr-slot__label">Student's note</span>
                <p className={`m05-scr-note${r.note ? '' : ' m05-scr-note--empty'}`}>{r.note || 'The student did not add a note.'}</p>
              </div>
            </div>
          </Card>

          {reviewed && (
            <Card>
              <CardHeader title="Response" icon="checkCircle" />
              <div className="ot-col" style={{ gap: 'var(--space-3)' }}>
                <div className="ot-grid ot-grid--3">
                  <KeyValue label="Decision" value={<StatusBadge status={slotStatusLabel(r.status)} />} />
                  <KeyValue
                    label="Reviewed by"
                    value={r.reviewedBy ? `${r.reviewedBy.fullName}${r.reviewedBy.role === 'coordinator' ? ' (Coordinator)' : ''}` : '—'}
                  />
                  <KeyValue label="Reviewed on" value={formatDateTime(r.reviewedAt)} />
                </div>
                <p className={`m05-scr-note${r.responseNote ? '' : ' m05-scr-note--empty'}`}>{r.responseNote || 'No response note.'}</p>
              </div>
            </Card>
          )}
        </div>

        <div className="ot-col" style={{ gap: 'var(--space-3)' }}>
          <Card>
            <CardHeader
              title="Student"
              icon="user"
              action={
                studentLink && (
                  <Button size="sm" as={Link} to={studentLink} iconRight="arrowRight">
                    Open
                  </Button>
                )
              }
            />
            <div className="ot-grid ot-grid--2">
              <KeyValue label="Name" value={s?.fullName} />
              <KeyValue label="Student ID" value={<span className="ot-mono">{s?.studentId}</span>} />
              <KeyValue label="Major · Semester" value={s ? `${majorLabel(s.major)} · ${s.currentSemester}` : '—'} />
              <KeyValue label="Advisor" value={r.advisor?.fullName ?? <Badge tone="warning">Unassigned</Badge>} />
              <KeyValue label="Schedule" value={r.schedule ? <StatusBadge status={SCHEDULE_STATUS[r.schedule.status] ?? r.schedule.status} /> : '—'} />
              <KeyValue label="Workflow status" value={r.studentWorkflow?.status ? <StatusBadge status={r.studentWorkflow.status} /> : '—'} />
            </div>
          </Card>

          <Card>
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
                      {r.reviewedBy ? ` by ${r.reviewedBy.fullName}` : ''}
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
      </div>
    </>
  );
}
