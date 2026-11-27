import { createContext, useContext, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Button, Icon, Modal, TextField, Tooltip, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { REOPEN_REASON_MAX, backToDraftAdvisingSchedule } from '../../m09-schedules/advisingSchedules';
import { useAdvisingState } from './queue';
import './journey.css';

/** Pieces of the advising schedule journey (ScheduleJourney) that the step components use. */

/**
 * The sticky footer of every step, one row: the status on the far left (status: e.g. <SavedStatus />), and on the far right
 * "Back" (not on step 1) then the step's action(s). The reason an action is blocked is never text here: it is the
 * action's Tooltip (hover and keyboard focus), on a button that stays focusable (aria-disabled, class m05-jr-blocked).
 */
export function JourneyFooter({ back, status, children }) {
  return (
    <div className="m05-jr-foot">
      <span className="m05-jr-foot__status">{status}</span>
      <span className="m05-jr-foot__right">
        {back && (
          <Button variant="secondary" icon="arrowLeft" as={Link} to={back}>
            Back
          </Button>
        )}
        {children}
      </span>
    </div>
  );
}

/**
 * The student's name in a journey header: a link to their profile that looks like one (a dotted underline always; teal and a solid
 * underline on hover and keyboard focus; a tooltip "Open Yara's profile" BELOW the name, so the card's top edge never clips it).
 * The hit area is at least 44px tall.
 */
export function StudentNameLink({ to, name }) {
  return (
    <Tooltip text={`Open ${name.split(' ')[0]}'s profile`} placement="bottom" align="start">
      <Link to={to} className="m05-jr-ehead__name">
        <span className="m05-jr-ehead__nametext">{name}</span>
      </Link>
    </Tooltip>
  );
}

/** Set by the journey: true when a coordinator is looking at an advisor's draft (the footer then says "· under your name"). */
export const CoordinatorEditContext = createContext(false);

const savedText = (d) => new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' , timeZone: 'Africa/Cairo' });

/**
 * The footer's small muted status: "Saving…" · "Saved 26 Nov, 01:09" · "Not saved yet". For a coordinator on an advisor's draft it
 * adds "· under your name" and an info button whose tooltip (hover and focus) gives the full sentence.
 */
export function SavedStatus({ at, saving = false }) {
  const coordinator = useContext(CoordinatorEditContext);
  const text = saving ? 'Saving…' : at ? `Saved ${savedText(at)}` : 'Not saved yet';
  return (
    <span className="m05-jr-saved" aria-live="polite">
      <span>{coordinator ? `${text} · Under your name` : text}</span>
      {coordinator && (
        <Tooltip text="As coordinator you can edit this draft; your changes are saved under your name.">
          <button type="button" className="m05-jr-saved__info" aria-label="About editing as coordinator">
            <Icon name="info" size={15} />
          </button>
        </Tooltip>
      )}
    </span>
  );
}

/**
 * Coordinator editing an advisor's draft: guard(fn) asks ONCE per session and student ("Edit Dr. X's draft?") before
 * the first change, then runs fn. Outside the journey (or for the student's own advisor) it just runs fn.
 */
export const EditGuardContext = createContext((fn) => fn());
export const useEditGuard = () => useContext(EditGuardContext);

/** The card of a step that can't be used yet (no draft / no courses): one alert and the way back to step 1. */
export function StepLocked({ title, text, to, label }) {
  return (
    <section className="m05-jr-card">
      <Alert tone="info" title={title}>
        {text}{' '}
        <Button size="sm" variant="primary" as={Link} to={to}>
          {label}
        </Button>
      </Alert>
    </section>
  );
}


/**
 * "Courses are locked because this schedule is Ready for Student Review." in ONE row: icon + text on the left, the
 * buttons on the right ("Go to Review" + "Reopen draft" when a processed schedule may be reopened, req 82, or "Back to draft"
 * when it is Ready: backToDraft = { scheduleId, studentName, onDone }).
 * It wraps under 600px.
 */
const BACK_TO_DRAFT_MIN = 10;

/**
 * "Back to draft" for a READY schedule (the advisor / coordinator): a small dialog asking for the reason (required, 10+
 * characters, saved in the activity history), then the schedule is a draft again and editable. Same look as the Reopen dialog.
 */
export function BackToDraftDialog({ open, onClose, scheduleId, studentName, onDone }) {
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setReason('');
      setError('');
    }
  }, [open]);
  const submit = async () => {
    if (reason.trim().length < BACK_TO_DRAFT_MIN) {
      setError(`Write at least ${BACK_TO_DRAFT_MIN} characters.`);
      return;
    }
    setBusy(true);
    try {
      await backToDraftAdvisingSchedule(scheduleId, reason.trim());
      toast('The schedule is a draft again');
      onClose();
      onDone?.();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      onClose={() => !busy && onClose()}
      title="Take This Schedule Back to a Draft?"
      description={`It becomes a draft again and is hidden from ${studentName ?? 'the student'} until it is marked ready for student review again.`}
      icon="pencil"
      width={480}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" icon="pencil" loading={busy} onClick={submit}>
            Back to draft
          </Button>
        </>
      }
    >
      <TextField
        label="Reason for taking it back"
        placeholder="e.g. The student asked for a different tutorial"
        value={reason}
        maxLength={REOPEN_REASON_MAX}
        onChange={(e) => {
          setReason(e.target.value);
          if (error) setError('');
        }}
        error={error}
        hint="Required. It is saved in the activity history."
        autoFocus
      />
    </Modal>
  );
}

export function LockedNotice({ text, reviewTo, canReopen, backToDraft }) {
  const [asking, setAsking] = useState(false);
  // a processed schedule can't be reopened after the advising deadline: no button, one plain line instead
  const advising = useAdvisingState();
  const closed = Boolean(canReopen) && advising?.level === 'passed';
  return (
    <div className="m05-jr-locked" role="status">
      <span className="m05-jr-locked__text">
        <Icon name="info" size={18} />
        <span>
          {text}
          {closed && <span className="m05-jr-locked__why">The advising deadline has passed, so this schedule can no longer be reopened.</span>}
        </span>
      </span>
      <span className="m05-jr-locked__actions">
        <Button size="sm" variant="secondary" as={Link} to={reviewTo}>
          Go to review
        </Button>
        {canReopen && !closed && (
          <Button size="sm" variant="ghost" as={Link} to={`${reviewTo}?reopen=1`}>
            Reopen draft
          </Button>
        )}
        {backToDraft && (
          <Button size="sm" variant="ghost" onClick={() => setAsking(true)}>
            Back to draft
          </Button>
        )}
      </span>
      {backToDraft && <BackToDraftDialog open={asking} onClose={() => setAsking(false)} scheduleId={backToDraft.scheduleId} studentName={backToDraft.studentName} onDone={backToDraft.onDone} />}
    </div>
  );
}

/** A small status chip: tone = neutral | muted | warning | info | success | danger */
export function Chip({ tone = 'neutral', children }) {
  return <span className={`m05-jr-chip is-${tone}`}>{children}</span>;
}

/** A 6px bar: primary, warning at 90% or more, danger when over (tone: fixed, e.g. a progress bar). */
export function MiniBar({ value, max, label, tone: fixed }) {
  const ratio = max > 0 ? value / max : 0;
  const tone = fixed ?? (value > max ? 'danger' : ratio >= 0.9 ? 'warning' : 'primary');
  return (
    <span className={`m05-jr-bar is-${tone}`} role="progressbar" aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} aria-label={label}>
      <span style={{ width: `${Math.min(100, ratio * 100)}%` }} />
    </span>
  );
}
