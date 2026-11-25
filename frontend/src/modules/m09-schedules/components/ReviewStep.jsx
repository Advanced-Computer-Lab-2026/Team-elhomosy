import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert, Button, ConfirmDialog, Modal, TextField, useToast } from '../../../components/ui';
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
import { JourneyFooter } from '../../m05-advisors/journey/JourneyParts';
import { fetchMandatoryCandidates } from '../../m10-academic/api';
import { fetchExtraHoursRequests } from '../../m08-templates/api';
import '../advising-schedules.css';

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

  // Reqs 64, 83: this student's requests still waiting (shown under "Waiting on others"; they don't block on their own)
  const [requestWaits, setRequestWaits] = useState([]);
  const sid = journey?.student?.student?.studentId;
  useEffect(() => {
    let alive = true;
    Promise.all([
      fetchMandatoryCandidates(studentId).catch(() => ({ items: [] })),
      sid ? fetchExtraHoursRequests(`search=${encodeURIComponent(sid)}&limit=100`).catch(() => ({ items: [] })) : { items: [] },
    ]).then(([cand, eh]) => {
      if (!alive) return;
      const rows = (cand.items ?? [])
        .filter((c) => c.removal?.status === 'Pending')
        .map((c) => ({ key: `removal-${c.courseCode}`, type: 'removal', text: `Removal of ${c.courseCode} is waiting for the coordinator`, kind: 'Waiting · removal request', icon: 'clock', fix: 'removals' }));
      (eh.items ?? [])
        .filter((r) => String(r.student?._id) === String(studentId) && (r.status === 'pending' || (r.status === 'approved' && !['Paid', 'Deferred to Next Installment'].includes(r.settlementStatus))))
        .forEach((r) =>
          rows.push({
            key: `eh-${r._id}`,
            type: 'extra_hours_request',
            text: `${r.reference ?? 'Extra-hours request'} (+${r.totalHours} h) is ${r.status === 'pending' ? 'waiting for the coordinator' : 'approved, waiting for the student to pay'}`,
            kind: r.status === 'pending' ? 'Waiting · extra-hours approval' : 'Waiting · payment',
            icon: 'clock',
            fix: 'extraHours',
          })
        );
      setRequestWaits(rows);
    });
    return () => {
      alive = false;
    };
  }, [studentId, sid]);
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
  const counts = reviewCounts(s);
  const sessions = weekSessions(s.entries);
  const fixLinks = {
    draft: links[0], // step 1: courses (prerequisites, mandatory, credit hours)
    assign: links[1], // step 2: groups (missing groups, clashes, capacity)
    slotChanges: `/slot-change-requests?${new URLSearchParams({ status: 'pending', ...(st?.studentId ? { search: st.studentId } : {}) })}`,
    // only the Coordinator's extra-hours list has a search; an Advisor's lists their own students
    extraHours: isCoordinator && st?.studentId ? `/extra-hours-requests?search=${encodeURIComponent(st.studentId)}` : '/extra-hours-requests',
    removals: `/removal-requests?${new URLSearchParams({ ...(st?.studentId ? { search: st.studentId } : {}) })}`,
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
    // the footer is Back + this one action; the reason it is disabled is its tooltip (the fixes are listed above)
    actions = (
      <Button
        variant="primary"
        icon="check"
        disabled={!v.canMarkReady || busy}
        title={v.canMarkReady ? undefined : `Fix ${items(counts.fix)} first`}
        onClick={() => setDialog('ready')}
      >
        Mark ready for student review
      </Button>
    );
  } else if (s.status === 'ready_for_review') {
    actions = (
      <Button
        variant="primary"
        icon="checkCircle"
        disabled={!v.canProcess || busy}
        title={v.canProcess ? undefined : slotChanges || extraHours ? processBlocked : `Fix ${items(counts.fix)} first`}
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

  // the disabled action's reason, as visible text in the footer (the same as its title)
  let actionNote = null;
  // only one visible reason stays: processing blocked by requests waiting on others (a link to that row)
  if (s.status === 'ready_for_review' && !v.canProcess && (slotChanges || extraHours)) {
    // the reason is a link to its row in "Before it can be processed" (the first blocker, else the section)
    const toBlocker = () => {
      const type = slotChanges ? 'slot_change' : extraHours ? 'extra_hours' : null;
      const el = (type && document.querySelector(`.m09-sd-row[data-type="${type}"]`)) || document.getElementById('m09-sd-review');
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el?.querySelector?.('a, button')?.focus({ preventScroll: true });
    };
    actionNote = (
      <button type="button" className="m09-sd-blocked" onClick={toBlocker}>
        {processBlocked}
      </button>
    );
  }
  else if (s.status === 'processed' && !v.canReopen) actionNote = 'This schedule can no longer be reopened';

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

      <section className="m05-jr-card m09-sd">
        {/* "Before it can be marked ready / processed" first: what blocks the action, above the timetable */}
        {s.status !== 'processed' && (
          <>
            <ReviewList
              schedule={s}
              links={fixLinks}
              // extra-hours requests the server already lists as blockers are not repeated
              extraWaits={(v.blockers ?? []).some((b) => b.type === 'extra_hours') ? requestWaits.filter((w) => w.type !== 'extra_hours_request') : requestWaits}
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
              <span className={over ? 'm09-sd-over' : undefined}>{`${s.totals.creditHours} of ${s.totals.allowance} h`}</span>
            </span>
          </div>
          {sessions.length === 0 ? (
            <p className="m09-sd-muted">{s.entries.length ? 'No groups are chosen yet, so there is nothing to draw.' : 'No courses in this schedule yet.'}</p>
          ) : (
            <WeekGrid sessions={sessions} showRooms />
          )}
        </section>

      </section>

      <JourneyFooter back={links[1]} note={actionNote}>
        {actions}
      </JourneyFooter>
    </>
  );
}
