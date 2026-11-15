import { useCallback, useEffect, useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import {
  PageHeader,
  Card,
  CardHeader,
  KeyValue,
  StatusBadge,
  Badge,
  Note,
  Alert,
  Spinner,
  DataTable,
  Button,
  ConfirmDialog,
  Modal,
  TextField,
  useToast,
} from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import WeekGrid from '../../m08-templates/components/WeekGrid'; // Module 8's weekly grid, reused as is (like MySchedulePage)
import {
  fetchAdvisingSchedule,
  markScheduleReady,
  processAdvisingSchedule,
  reopenAdvisingSchedule,
  REOPEN_REASON_MAX,
  entriesToWeekSessions,
  scheduleStatusLabel,
  sessionText,
  ISSUE_TYPE_LABELS,
  SLOT_TYPE_LABELS,
  STANDING_LABELS,
} from '../advisingSchedules';
import { formatDateTime, majorLabel } from '../removalRequests';
import '../advising-schedules.css';

const LIST_LABEL = 'Advising schedules';

/** One slot of a course in the table: the chosen group (sessions, seats), "Not chosen", or "—" when the course has none. */
function SlotCell({ slot }) {
  if (!slot) return <span className="ot-muted">—</span>;
  if (!slot.group) return <Badge tone="warning">Not chosen</Badge>;
  const g = slot.group;
  const over = g.assignedCount > g.maxCapacity;
  return (
    <span className="m09-as-slot">
      <span className="m09-as-slot__title">Group {g.groupNumber}</span>
      {g.sessions.map((s) => (
        <span key={`${s.day}-${s.startTime}`} className="m09-as-slot__meta">
          {sessionText(s)}
        </span>
      ))}
      <span className="m09-as-slot__meta">
        {over ? <Badge tone="danger">Over capacity</Badge> : null} {g.assignedCount} of {g.maxCapacity} seats
      </span>
    </span>
  );
}

/** The issues grouped under their type's heading, in the order the backend found them. */
function IssueList({ issues }) {
  const groups = [];
  for (const issue of issues) {
    let g = groups.find((x) => x.type === issue.type);
    if (!g) groups.push((g = { type: issue.type, items: [] }));
    g.items.push(issue);
  }
  return (
    <div className="m09-as-issues">
      {groups.map((g) => (
        <div key={g.type} className="m09-as-issues__group">
          <span className="m09-as-issues__title">
            {ISSUE_TYPE_LABELS[g.type] ?? g.type} ({g.items.length})
          </span>
          <ul className="m09-as-issues__list">
            {g.items.map((i) => (
              <li key={i.message}>{i.message}</li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/**
 * MODULE 9 (reqs 79-82): one advising student's schedule for the current term, with its Ready (80), Process (81) and
 * Reopen (82) actions in the header.
 * Shows the student, every course with its chosen lecture / tutorial / lab groups, the validation issues that block
 * "Ready for Student Review" and processing, and what else blocks processing (pending slot-change requests,
 * unresolved extra hours). Advisors can only open their own students' schedules (the API answers 403 otherwise).
 */
export default function AdvisingScheduleDetailsPage() {
  const { id } = useParams();
  const location = useLocation();
  // The breadcrumb goes back to the list with the same search / filters / page it had when this schedule was opened.
  const LIST = { label: LIST_LABEL, to: `/advising-schedules${location.state?.listSearch ?? ''}` };
  const toast = useToast();
  const [schedule, setSchedule] = useState(null);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState(null); // 'ready' | 'process' | 'reopen' while its dialog is open
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [reason, setReason] = useState(''); // req 82
  const [reasonError, setReasonError] = useState('');

  const openReopen = () => {
    setReason('');
    setReasonError('');
    setDialog('reopen');
  };
  const submitReopen = () => {
    if (!reason.trim()) {
      setReasonError('Give a reason for reopening this schedule');
      return;
    }
    runAction(() => reopenAdvisingSchedule(schedule._id, reason.trim()), 'Schedule reopened. It is a draft again and hidden from the student');
  };

  /** Runs one action (80-82): on success the page shows the refreshed schedule; on failure the reason, and reloads. */
  const runAction = async (call, successMessage) => {
    setBusy(true);
    setActionError('');
    try {
      const { schedule: fresh } = await call();
      setSchedule(fresh);
      toast(successMessage);
    } catch (err) {
      setActionError(errorMessage(err));
      load(); // the schedule may have changed meanwhile: show its current issues
    } finally {
      setBusy(false);
      setDialog(null);
    }
  };

  const load = useCallback(() => {
    let alive = true;
    setError('');
    fetchAdvisingSchedule(id)
      .then(({ schedule: s }) => alive && setSchedule(s))
      .catch((err) => alive && setError(errorMessage(err)));
    return () => {
      alive = false;
    };
  }, [id]);

  useEffect(() => {
    setSchedule(null);
    return load();
  }, [load]);

  if (error && !schedule) {
    return (
      <>
        <PageHeader title="Advising schedule" breadcrumbs={[LIST, { label: 'Schedule' }]} />
        <Alert tone="danger" title="Could not open this schedule">
          {error}
        </Alert>
      </>
    );
  }
  if (!schedule) return <Spinner />;

  const s = schedule;
  const st = s.student;
  const v = s.validation;
  const slotOf = (entry, type) => entry.slots.find((x) => x.type === type) ?? null;
  const weekSessions = entriesToWeekSessions(s.entries);
  const hasClash = v.issues.some((i) => i.type === 'clash');

  // The one primary action for the current status (reqs 80, 81; 82 next). A blocked action stays visible,
  // disabled, with the reason on hover; the Validation card lists the details.
  let action = null;
  let blockedNote = null;
  if (s.status === 'draft') {
    action = (
      <Button variant="primary" icon="check" disabled={!v.canMarkReady || busy} title={v.readyReason ?? undefined} onClick={() => setDialog('ready')}>
        Mark ready for student review
      </Button>
    );
    if (!v.canMarkReady && v.readyReason) blockedNote = `Not ready for student review yet: ${v.readyReason.toLowerCase()}.`;
  } else if (s.status === 'ready_for_review') {
    action = (
      <Button variant="primary" icon="checkCircle" disabled={!v.canProcess || busy} title={v.processReason ?? undefined} onClick={() => setDialog('process')}>
        Process schedule
      </Button>
    );
    if (!v.canProcess && v.processReason) blockedNote = `Can't be processed yet: ${v.processReason.toLowerCase()}.`;
  } else if (s.status === 'processed') {
    action = (
      <Button variant="primary" icon="pencil" disabled={!v.canReopen || busy} onClick={openReopen}>
        Reopen schedule
      </Button>
    );
  }

  return (
    <>
      <PageHeader
        title={`${st?.fullName ?? 'Student'}'s schedule`}
        subtitle={[s.term?.name, `Version ${s.version}`, s.processedAt ? `Processed ${formatDateTime(s.processedAt)}` : null].filter(Boolean).join(' · ')}
        breadcrumbs={[LIST, { label: st?.fullName ?? 'Schedule' }]}
        actions={
          <>
            <StatusBadge status={scheduleStatusLabel(s.status)} />
            {action}
          </>
        }
      />

      {error && <Alert tone="danger">{error}</Alert>}
      {actionError && (
        <Alert tone="danger" title="The action was not done">
          {actionError}
        </Alert>
      )}
      {blockedNote && <Note>{blockedNote}</Note>}

      <ConfirmDialog
        open={dialog === 'ready'}
        onClose={() => !busy && setDialog(null)}
        onConfirm={() => runAction(() => markScheduleReady(s._id), 'Schedule marked ready for student review')}
        title="Mark ready for student review?"
        confirmLabel="Mark ready"
        tone="info"
        loading={busy}
      >
        {st?.fullName ?? 'The student'} will be able to see this schedule (read-only) and ask for slot changes. After this, its groups
        can only change through slot-change requests.
      </ConfirmDialog>

      <ConfirmDialog
        open={dialog === 'process'}
        onClose={() => !busy && setDialog(null)}
        onConfirm={() => runAction(() => processAdvisingSchedule(s._id), 'Schedule processed')}
        title="Process this schedule?"
        confirmLabel="Process schedule"
        tone="info"
        loading={busy}
      >
        {st?.fullName ?? "The student"}'s schedule (version {s.version}) becomes final for {s.term?.name ?? 'this term'} and can be
        downloaded. It is recorded in the activity history under your name. To change it later, reopen it with a reason.
      </ConfirmDialog>

      <Modal
        open={dialog === 'reopen'}
        onClose={() => !busy && setDialog(null)}
        title="Reopen this schedule?"
        description={`It becomes a draft again (version ${s.version + 1}) and is hidden from ${st?.fullName ?? 'the student'} until it is marked ready for student review again.`}
        icon="pencil"
        width={480}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDialog(null)} disabled={busy}>
              Cancel
            </Button>
            <Button variant="primary" icon="pencil" loading={busy} onClick={submitReopen}>
              Reopen schedule
            </Button>
          </>
        }
      >
        <TextField
          label="Reason for reopening"
          placeholder="e.g. A mandatory course was approved for removal"
          value={reason}
          maxLength={REOPEN_REASON_MAX}
          onChange={(e) => {
            setReason(e.target.value);
            if (reasonError) setReasonError('');
          }}
          error={reasonError}
          hint="Required. It is saved in the activity history."
          autoFocus
        />
      </Modal>

      <div className="m09-as-grid">
        <Card>
          <CardHeader title="Student" icon="user" />
          <div className="ot-grid ot-grid--2">
            <KeyValue label="Name" value={st?.fullName ?? '—'} />
            <KeyValue label="Student ID" value={st ? <span className="ot-mono">{st.studentId}</span> : '—'} />
            <KeyValue label="Major · Semester" value={st ? `${majorLabel(st.major)} · ${st.currentSemester}` : '—'} />
            <KeyValue label="Academic standing" value={STANDING_LABELS[st?.academicStanding] ?? '—'} />
            <KeyValue label="Advisor" value={s.advisor?.fullName ?? <Badge tone="warning">Unassigned</Badge>} />
            <KeyValue label="Workflow status" value={st?.workflow?.status ? <StatusBadge status={st.workflow.status} /> : '—'} />
          </div>
          {st?.workflow?.blockingStep && <KeyValue label="Blocking step" value={st.workflow.blockingStep} />}
        </Card>

        <Card>
          <CardHeader title="Validation" icon="checkCircle" />
          <div className="ot-col">
            {v.issues.length === 0 ? (
              <Alert tone="success" title="No validation issues">
                Every course has its groups, and no rule is broken.
              </Alert>
            ) : (
              <>
                <Alert tone="danger" title={`${v.issues.length} validation issue${v.issues.length === 1 ? '' : 's'}`}>
                  Fix these before the schedule can be marked ready or processed.
                </Alert>
                <IssueList issues={v.issues} />
              </>
            )}
            {v.blockers.length > 0 && (
              <Alert tone="warning" title="Processing is blocked">
                <ul className="m09-as-issues__list">
                  {v.blockers.map((b) => (
                    <li key={b.message}>{b.message}</li>
                  ))}
                </ul>
              </Alert>
            )}
            {v.notes.map((n) => (
              <Note key={n}>{n}</Note>
            ))}
          </div>
        </Card>

        <Card className="m09-as-wide">
          <CardHeader title="Weekly view" icon="calendar" />
          {weekSessions.length === 0 ? (
            <Note>No groups are chosen yet, so there is nothing to draw.</Note>
          ) : (
            <div className="ot-col">
              <WeekGrid sessions={weekSessions} showRooms />
              {hasClash && <Note>Classes outlined in red share a time slot. The Validation card lists each clash.</Note>}
            </div>
          )}
        </Card>

        <Card className="m09-as-wide">
          <CardHeader title={`Courses · ${s.totals.creditHours} of ${s.totals.allowance} credit hours`} icon="book" />
          <DataTable
            caption="Courses and groups"
            rows={s.entries}
            rowKey={(e) => e.course._id}
            columns={[
              {
                key: 'course',
                header: 'Course',
                render: (e) => (
                  <span className="m09-as-course">
                    <span className="ot-mono">{e.course.code ?? '—'}</span>
                    <span className="ot-muted">{e.course.name ?? 'Unknown course'}</span>
                    {e.offering && !e.offering.isPublished && <Badge tone="danger">Not published</Badge>}
                    {e.isMandatory && <Badge tone="info">Mandatory</Badge>}
                  </span>
                ),
              },
              { key: 'hours', header: 'Hours', align: 'right', render: (e) => e.course.creditHours ?? '—' },
              ...['lecture', 'tutorial', 'lab'].map((type) => ({
                key: type,
                header: SLOT_TYPE_LABELS[type],
                render: (e) => <SlotCell slot={slotOf(e, type)} />,
              })),
            ]}
            empty={<Note>No courses in this schedule yet.</Note>}
          />
        </Card>
      </div>
    </>
  );
}
