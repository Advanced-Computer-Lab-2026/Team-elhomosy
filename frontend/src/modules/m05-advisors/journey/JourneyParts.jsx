import { createContext, useContext } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Button, Icon } from '../../../components/ui';
import './journey.css';

/** Pieces of the advising schedule journey (ScheduleJourney) that the step components use. */

/** The sticky footer of every step: "Back" on the left (not on step 1), the step's action(s) on the right. */
export function JourneyFooter({ back, note, children }) {
  return (
    <div className="m05-jr-foot">
      <span>
        {back && (
          <Button variant="secondary" icon="arrowLeft" as={Link} to={back}>
            Back
          </Button>
        )}
      </span>
      <span className="m05-jr-foot__right">
        {/* why the action is disabled, as visible text (never only a tooltip) */}
        {note && <span className="m05-jr-foot__note">{note}</span>}
        {children}
      </span>
    </div>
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
 * buttons on the right ("Go to Review" + "Reopen draft" when a processed schedule may be reopened, req 82).
 * It wraps under 600px.
 */
export function LockedNotice({ text, reviewTo, canReopen }) {
  return (
    <div className="m05-jr-locked" role="status">
      <span className="m05-jr-locked__text">
        <Icon name="info" size={18} />
        {text}
      </span>
      <span className="m05-jr-locked__actions">
        <Button size="sm" variant="secondary" as={Link} to={reviewTo}>
          Go to Review
        </Button>
        {canReopen && (
          <Button size="sm" variant="ghost" as={Link} to={`${reviewTo}?reopen=1`}>
            Reopen draft
          </Button>
        )}
      </span>
    </div>
  );
}
