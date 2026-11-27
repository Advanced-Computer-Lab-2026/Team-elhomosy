import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert, Button, ConfirmDialog, Modal, TextField, Tooltip, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import WeekGrid from '../../m08-templates/components/WeekGrid'; // Module 8's weekly grid (with its optional tag / clashWith)
import {
  fetchAdvisingSchedule,
  markScheduleReady,
  processAdvisingSchedule,
  reopenAdvisingSchedule,
  REOPEN_REASON_MAX,
} from '../advisingSchedules';
import { ReviewList, reviewCounts, weekSessions } from './ScheduleReview';
import { BackToDraftDialog, JourneyFooter, SavedStatus } from '../../m05-advisors/journey/JourneyParts';
import '../advising-schedules.css';
import ExtraHoursTag from './ExtraHoursTag';

/**
 * MODULE 9 (reqs 79-82): step 3 "Review & process" of an advising student's schedule
 * (/advising-students/:id/schedule/review; the header, status and stepper come from the journey, ScheduleJourney).
 *   card    Weekly schedule (n courses · x of allowance h) · "Before it can be marked ready / processed": the
 *           validation issues (79) and processing blockers (81), each with the step where it is fixed
 *   footer  Back (Assign groups) · the one action for the status, disabled with the reason:
 *           Draft: Mark ready (80) · Ready: Process (81) · Processed: Reopen with a reason (82)
 * ?reopen=1 (the "Reopen draft" button on steps 1 and 2) opens the reopen dialog straight away.
 * Advisors can only open their own students' schedules (the API answers 403 otherwise).
 */
export default function ReviewStep({ scheduleId: id, reload, links, isCoordinator, studentId, data: journey }) {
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
      reload?.(); // the header's status and the stepper follow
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
        <section className="m05-jr-card">
          <Alert tone="danger" title="Could not open this schedule">
            {error}{' '}
            <Button size="sm" variant="secondary" onClick={load}>
              Try again
            </Button>
          </Alert>
        </section>
        <JourneyFooter back={links[1]} />
      </>
    );
  }
  if (!schedule) {
    return (
      <>
        <section className="m05-jr-card" role="status" aria-label="Loading">
          <span className="m05-jr-skel" style={{ width: '40%', height: 20 }} />
          <span className="m05-jr-skel" style={{ width: '100%', height: 320, marginTop: 12 }} />
        </section>
        <JourneyFooter back={links[1]} />
      </>
    );
  }

  const s = schedule;
  const st = s.student;
  const v = s.validation;
  const counts = reviewCounts(s, isCoordinator);
  const sessions = weekSessions(s.entries);
  const fixLinks = {
    draft: links[0], // step 1: courses (prerequisites, mandatory, credit hours)
    assign: links[1], // step 2: groups (missing groups, clashes, capacity)
    slotChanges: `/slot-change-requests?${new URLSearchParams({ status: 'pending', ...(st?.studentId ? { search: st.studentId } : {}) })}`,
    extraHours: st?.studentId ? `/extra-hours-requests?search=${encodeURIComponent(st.studentId)}` : '/extra-hours-requests',
    removals: `/removal-requests?${new URLSearchParams({ ...(st?.studentId ? { search: st.studentId } : {}) })}`,
    profile: isCoordinator ? `/students/${st?._id}` : `/advising-students/${st?._id}`,
  };
  const items = (n) => `${n} item${n === 1 ? '' : 's'}`;
  // "Blocked: 2 slot change requests pending" (the blockers, else what is left to fix)
  const slotChanges = (v.blockers ?? []).filter((b) => b.type === 'slot_change').length;
  const extraHours = (v.blockers ?? []).filter((b) => b.type === 'extra_hours').length;
  const processBlocked = `Blocked: ${
    [
      slotChanges && `${slotChanges} slot change request${slotChanges === 1 ? '' : 's'} pending`,
      extraHours && `${extraHours} extra hours request${extraHours === 1 ? '' : 's'} not settled`,
      counts.fix && `${items(counts.fix)} to fix`,
    ]
      .filter(Boolean)
      .join(' · ') || v.processReason || 'see the list under the schedule'
  }`;
  const over = s.totals.creditHours > (s.totals.limit ?? s.totals.allowance); // the limit counts extra hours (pending ones cover their own course)
  const bachelorSeason = s.bachelorProject?.season ?? journey?.schedule?.bachelorProject?.season ?? journey?.bachelor?.season ?? null;
  // req 60: the humanities taken with the project are paid on top (not in the allowance line); the status comes from the same
  // checks as the list above: no approved request = an issue, pending / approved-unpaid = a process blocker
  const humanities = bachelorSeason ? (journey?.schedule?.entries ?? []).filter((e) => e.course?.courseType === 'huma').map((e) => ({ code: e.course.code, hours: e.course.creditHours ?? 0 })) : [];
  let humaStatus = 'paid';
  if (humanities.length) {
    const blockers = s.validation?.blockers ?? [];
    const waiting = blockers.find((b) => b.type === 'extra_hours' && /Coordinator to approve|waiting for approval/i.test(b.message));
    const unpaid = blockers.find((b) => b.type === 'extra_hours');
    if (waiting) humaStatus = `${waiting.message.match(/EH-\d+/)?.[0] ?? 'Request'} · waiting for the Coordinator`;
    else if ((s.validation?.issues ?? []).some((i) => i.type === 'bachelor_extra_hours')) humaStatus = 'not requested yet';
    else if (unpaid) humaStatus = `${unpaid.message.match(/EH-\d+/)?.[0] ?? 'Request'} · approved · waiting for payment`;
  }

  // The one action for the current status (reqs 80, 81, 82). A blocked action stays visible, disabled, with the reason.
  let actions = null;
  if (s.status === 'draft') {
    // the footer is Back + this one action; the reason it is disabled is its tooltip (the fixes are listed above)
    // blocked = focusable (aria-disabled), a click does nothing, the reason is only a tooltip (hover and focus)
    const markButton = (
      <Button
        variant="primary"
        icon="check"
        className="m05-jr-blockable"
        disabled={busy}
        aria-disabled={!v.canMarkReady || undefined}
        onClick={() => {
          if (v.canMarkReady) setDialog('ready');
        }}
      >
        Mark ready for student review
      </Button>
    );
    actions = v.canMarkReady ? (
      markButton
    ) : (
      <Tooltip text={`Fix ${items(counts.fix)} first`} align="end">
        {markButton}
      </Tooltip>
    );
  } else if (s.status === 'ready_for_review') {
    // Blocked: it stays focusable (aria-disabled, not `disabled`) so the reason can be read on hover AND on focus,
    // in a tooltip linked with aria-describedby. A click does nothing. When it is blocked is unchanged (v.canProcess).
    const blocked = !v.canProcess;
    const processButton = (
      <Button
        variant="primary"
        icon="checkCircle"
        className="m09-sd-process m05-jr-blockable"
        disabled={busy}
        aria-disabled={blocked || undefined}
        onClick={() => {
          if (!blocked) setDialog('process');
        }}
      >
        Process schedule
      </Button>
    );
    const process = blocked ? (
      <Tooltip text={slotChanges || extraHours ? processBlocked : `Fix ${items(counts.fix)} first`} align="end">
        {processButton}
      </Tooltip>
    ) : (
      processButton
    );
    // a Ready schedule is read-only: "Back to draft" is how the advisor / coordinator changes it (a reason is asked for)
    actions = (
      <>
        <Button variant="secondary" icon="pencil" disabled={busy} onClick={() => setDialog('backToDraft')}>
          Back to draft
        </Button>
        {process}
      </>
    );
  } else if (s.status === 'processed') {
    const reopenButton = (
      <Button
        variant="secondary"
        icon="pencil"
        className="m05-jr-blockable"
        disabled={busy || !v.canReopen}
        onClick={openReopen}
      >
        Reopen
      </Button>
    );
    actions = reopenButton; // when it can't be reopened (the advising deadline passed) it is disabled; the reason is in the footer's left side
  }

  return (
    <>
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
        title="Mark Ready for Student Review?"
        confirmLabel="Mark ready"
        tone="info"
        loading={busy}
      >
        {st?.fullName ?? 'The student'} can see it (read-only) and ask for slot changes. Groups then change only through those requests.
      </ConfirmDialog>

      <ConfirmDialog
        open={dialog === 'process'}
        onClose={() => !busy && setDialog(null)}
        onConfirm={() => runAction(() => processAdvisingSchedule(s._id), 'Schedule processed')}
        title="Process This Schedule?"
        confirmLabel="Process schedule"
        tone="info"
        loading={busy}
      >
        It becomes final and downloadable, logged under your name. To change it later, reopen it with a reason.
      </ConfirmDialog>

      <Modal
        open={dialog === 'reopen'}
        onClose={() => !busy && setDialog(null)}
        title="Reopen This Schedule?"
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

      <BackToDraftDialog open={dialog === 'backToDraft'} onClose={() => setDialog(null)} scheduleId={s._id} studentName={st?.fullName} onDone={() => { load(); reload?.(); }} />

      <section className="m05-jr-card m09-sd">
        {/* "Before it can be marked ready / processed" first: what blocks the action, above the timetable */}
        {s.status !== 'processed' && (
          <>
            <ReviewList
              schedule={s}
              links={fixLinks}
              isCoordinator={isCoordinator}
            />
            <hr className="m09-sd-divider" />
          </>
        )}

        <section className="m09-sd-section" aria-labelledby="m09-sd-week">
          <div className="m09-sd-section__head">
            <h2 id="m09-sd-week" className="m09-sd-h2">
              Weekly schedule
            </h2>
            <span className="m09-sd-muted">
              {`${s.entries.length} course${s.entries.length === 1 ? '' : 's'} · `}
              <span className={over ? 'm09-sd-over' : undefined}>{`${bachelorSeason ? 'Allowance: ' : ''}${s.totals.creditHours} of ${s.totals.limit ?? s.totals.allowance} h`}</span>
            </span>
          </div>
          {/* req 60: the bachelor project has no sessions: a line above the week (its hours are not counted: only courses are) */}
          {bachelorSeason && <p className="m09-sd-muted">{`Bachelor project · ${bachelorSeason}${s.totals.bachelor ? ` · ${s.totals.bachelor.projectHours} h` : ''}`}</p>}
          {humanities.length > 0 && (
            <p className="m09-sd-muted">
              <strong>Extra hours with the bachelor project:</strong>
              {` ${humanities.map((h) => `${h.code} · ${h.hours} h`).join(', ')} (paid on top) · ${humaStatus}`}
            </p>
          )}
          {/* courses added with extra hours: their request and status (they block processing until settled, req 81) */}
          {s.entries.some((e) => e.extraHours && !humanities.some((h) => h.code === e.course.code)) && (
            <p className="m09-sd-muted m09-sd-ehlist">
              {s.entries
                .filter((e) => e.extraHours && !humanities.some((h) => h.code === e.course.code))
                .map((e) => (
                  <span key={e.course._id}>
                    <strong>{e.course.code}</strong> <ExtraHoursTag extraHours={e.extraHours} />
                  </span>
                ))}
            </p>
          )}
          {sessions.length === 0 ? (
            <p className="m09-sd-muted">{s.entries.length ? 'No groups are chosen yet, so there is nothing to draw.' : 'No courses in this schedule yet.'}</p>
          ) : (
            <WeekGrid sessions={sessions} showRooms />
          )}
        </section>

      </section>

      <JourneyFooter
        back={links[1]}
        status={
          <span className="m05-jr-foot__stack">
            <SavedStatus at={s.updatedAt} saving={busy} />
            {s.status === 'processed' && !v.canReopen && <span className="m05-jr-foot__why">{v.reopenReason ?? 'This schedule can no longer be reopened.'}</span>}
          </span>
        }
      >
        {actions}
      </JourneyFooter>
    </>
  );
}
