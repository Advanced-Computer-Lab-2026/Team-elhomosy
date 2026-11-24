import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { PageHeader, Card, Alert, Spinner, Button, ConfirmDialog, Modal, TextField, useToast } from '../../../components/ui';
import { useAuth } from '../../../context/AuthContext';
import { errorMessage } from '../../../api/client';
import WeekGrid from '../../m08-templates/components/WeekGrid'; // Module 8's weekly grid (with its optional tag / clashWith)
import {
  fetchAdvisingSchedule,
  markScheduleReady,
  processAdvisingSchedule,
  reopenAdvisingSchedule,
  REOPEN_REASON_MAX,
  scheduleStatusLabel,
} from '../advisingSchedules';
import { FactsStrip, ReviewList, reviewCounts, weekSessions } from '../components/ScheduleReview';
import StudentScheduleSteps, { scheduleStepLinks, studentStepCrumbs } from '../components/StudentScheduleSteps';
import '../advising-schedules.css';

/**
 * MODULE 9 (reqs 79-82): one advising student's schedule for the current term.
 *   header  "Advising students › <Name> › Review & process", h1 "Review & process", the one action for the status:
 *           Draft: (Assign groups) + Mark ready (80) · Ready: Process (81) · Processed: Reopen with a reason (82)
 *   steps   the student's journey (Choose courses › Assign groups › Review & process), status badge included
 * ?reopen=1 (the "Reopen draft" button on steps 1 and 2) opens the reopen dialog straight away.
 *   card    facts strip · Weekly schedule (n courses · x of allowance h) · "Before it can be marked ready /
 *           processed": the validation issues (79) and processing blockers (81), each with where to fix it
 * Advisors can only open their own students' schedules (the API answers 403 otherwise).
 */
export default function AdvisingScheduleDetailsPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const [schedule, setSchedule] = useState(null);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState(null); // 'ready' | 'process' | 'reopen' while its dialog is open
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [reason, setReason] = useState(''); // req 82
  const [reasonError, setReasonError] = useState('');
  const [params, setParams] = useSearchParams();
  const wantsReopen = params.get('reopen') === '1';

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

  // ?reopen=1: open the existing reopen dialog once the schedule is here (only if it may be reopened)
  const canReopen = Boolean(schedule?.validation?.canReopen);
  useEffect(() => {
    if (!wantsReopen || !schedule) return;
    if (canReopen) openReopen();
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('reopen');
        return next;
      },
      { replace: true }
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantsReopen, schedule, canReopen]);

  if (error && !schedule) {
    return (
      <>
        <PageHeader title="Review & process" />
        <Alert tone="danger" title="Could not open this schedule">
          {error}{' '}
          <Button size="sm" variant="secondary" onClick={load}>
            Try again
          </Button>
        </Alert>
      </>
    );
  }
  if (!schedule) return <Spinner />;

  const s = schedule;
  const st = s.student;
  const v = s.validation;
  const counts = reviewCounts(s);
  const sessions = weekSessions(s.entries);
  const isCoordinator = user?.role === 'coordinator';
  const stepLinks = scheduleStepLinks({ studentId: st?._id, scheduleId: s._id, isCoordinator });
  const links = {
    draft: stepLinks[0], // step 1: courses (prerequisites, mandatory, credit hours)
    assign: stepLinks[1], // step 2: groups (missing groups, clashes, capacity)
    slotChanges: `/slot-change-requests?${new URLSearchParams({ status: 'pending', ...(st?.studentId ? { search: st.studentId } : {}) })}`,
    // only the Coordinator's extra-hours list has a search; an Advisor's lists their own students
    extraHours: isCoordinator && st?.studentId ? `/extra-hours-requests?search=${encodeURIComponent(st.studentId)}` : '/extra-hours-requests',
    profile: isCoordinator ? `/students/${st?._id}` : `/advising-students/${st?._id}`,
  };
  const items = (n) => `${n} item${n === 1 ? '' : 's'}`;
  // "Blocked: 2 slot-change requests pending" (the blockers, else what is left to fix)
  const slotChanges = (v.blockers ?? []).filter((b) => b.type === 'slot_change').length;
  const extraHours = (v.blockers ?? []).filter((b) => b.type === 'extra_hours').length;
  const processBlocked = `Blocked: ${
    [
      slotChanges && `${slotChanges} slot-change request${slotChanges === 1 ? '' : 's'} pending`,
      extraHours && `${extraHours} extra-hours request${extraHours === 1 ? '' : 's'} not settled`,
      counts.fix && `${items(counts.fix)} to fix`,
    ]
      .filter(Boolean)
      .join(' · ') || v.processReason || 'see the list under the schedule'
  }`;
  const over = s.totals.creditHours > s.totals.allowance;

  // The one action for the current status (reqs 80, 81, 82). A blocked action stays visible, disabled, with the reason.
  let actions = null;
  if (s.status === 'draft') {
    const missingGroups = v.issues.some((x) => x.type === 'missing_slot');
    actions = (
      <>
        {missingGroups && (
          <Button variant="secondary" icon="layers" as={Link} to={links.assign}>
            Assign groups
          </Button>
        )}
        <Button
          variant="primary"
          icon="check"
          disabled={!v.canMarkReady || busy}
          title={v.canMarkReady ? undefined : `Fix the ${items(counts.fix)} listed under the schedule first`}
          onClick={() => setDialog('ready')}
        >
          Mark ready for student review
        </Button>
      </>
    );
  } else if (s.status === 'ready_for_review') {
    actions = (
      <Button
        variant="primary"
        icon="checkCircle"
        disabled={!v.canProcess || busy}
        title={v.canProcess ? undefined : processBlocked}
        onClick={() => setDialog('process')}
      >
        Process schedule
      </Button>
    );
  } else if (s.status === 'processed') {
    actions = (
      <Button variant="secondary" icon="pencil" disabled={!v.canReopen || busy} onClick={openReopen}>
        Reopen
      </Button>
    );
  }

  return (
    <>
      <PageHeader
        title="Review & process"
        breadcrumbs={studentStepCrumbs({ student: st, isCoordinator, step: 2 })}
        actions={<span className="m09-sd-actions">{actions}</span>}
        className="m09-sd-head"
      />
      <StudentScheduleSteps
        student={st}
        termName={s.term?.name}
        statusLabel={st?.workflow?.status ?? scheduleStatusLabel(s.status)}
        scheduleId={s._id}
        here={2}
        scheduleStatus={s.status}
        courseCount={s.entries.length}
        groupsComplete={!v.issues.some((x) => x.type === 'missing_slot')}
        isCoordinator={isCoordinator}
      />

      {error && <Alert tone="danger">{error}</Alert>}
      {actionError && (
        <Alert tone="danger" title="The action was not done">
          {actionError}
        </Alert>
      )}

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

      <Card className="m09-sd">
        <FactsStrip schedule={s} />

        <section className="m09-sd-section" aria-labelledby="m09-sd-week">
          <div className="m09-sd-section__head">
            <h2 id="m09-sd-week" className="m09-sd-h2">
              Weekly schedule
            </h2>
            <span className="m09-sd-muted">
              {`${s.entries.length} course${s.entries.length === 1 ? '' : 's'} · `}
              <span className={over ? 'm09-sd-over' : undefined}>{`${s.totals.creditHours} of ${s.totals.allowance} h`}</span>
            </span>
          </div>
          {sessions.length === 0 ? (
            <p className="m09-sd-muted">{s.entries.length ? 'No groups are chosen yet, so there is nothing to draw.' : 'No courses in this schedule yet.'}</p>
          ) : (
            <WeekGrid sessions={sessions} showRooms />
          )}
        </section>

        {s.status !== 'processed' && (
          <>
            <hr className="m09-sd-divider" />
            <ReviewList schedule={s} links={links} />
          </>
        )}
      </Card>
    </>
  );
}
