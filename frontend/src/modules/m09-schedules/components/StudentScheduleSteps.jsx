import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import { Icon, StatusBadge } from '../../../components/ui';
import '../student-steps.css';

/**
 * The advising scheduling journey for ONE student (/advising-scheduling/:id/courses | groups | review):
 *   1 Choose courses (Module 6) › 2 Assign groups (Module 7) › 3 Review & process (Module 9)
 * One look everywhere: done = filled primary circle + check · the page you are on = primary outline circle + bold
 * label · later steps = grey number · locked = grey with the reason as the tooltip.
 * Line 1: "<Name>'s schedule · <term>" + the status badge. Line 2: the steps, each linking to THIS student's page for
 * that step. The state comes from the schedule (scheduleSteps below); the page you are on is ringed.
 */

export const STEP_LABELS = ['Choose courses', 'Assign groups', 'Review & process'];

/**
 * Where the student is:
 *   no draft / no courses yet          1 current; 2 and 3 locked ("Choose courses first")
 *   draft with courses, groups missing 1 done, 2 current, 3 reachable
 *   draft with every group             1, 2 done, 3 current
 *   ready for review / processed       1, 2 done, 3 current (done when processed)
 * -> { current: 0-2, done: [bool, bool, bool], locked: [reason|null x3] }
 */
export function scheduleSteps({ scheduleStatus, courseCount = 0, groupsComplete = false }) {
  if (!scheduleStatus || (scheduleStatus === 'draft' && courseCount === 0)) {
    return { current: 0, done: [false, false, false], locked: [null, 'Choose courses first', 'Choose courses first'] };
  }
  if (scheduleStatus === 'draft' && !groupsComplete) return { current: 1, done: [true, false, false], locked: [null, null, null] };
  if (scheduleStatus === 'draft') return { current: 2, done: [true, true, false], locked: [null, null, null] };
  return { current: 2, done: [true, true, scheduleStatus === 'processed'], locked: [null, null, null] };
}

export const STEP_PATHS = ['courses', 'groups', 'review'];

/** The three pages of this student's schedule (the same for Advisors and the Coordinator), in Advising scheduling. */
export function scheduleStepLinks({ studentId }) {
  return STEP_PATHS.map((p) => `/advising-scheduling/${studentId}/${p}`);
}

/**
 * student { _id, fullName } · termName · statusLabel (shown as a StatusBadge) · scheduleId · here (0-2: this page)
 * scheduleStatus / courseCount / groupsComplete -> the state (see scheduleSteps) · isCoordinator
 * compact: only the steps (no name / status line), e.g. inside a pane whose header already shows the student
 */
// lockedAll (optional): every step locked with this reason as its title, e.g. "Assign an advisor first"
// readOnly (optional): the same steps, but none is a link (the Administrator's view of an advising student)
export default function StudentScheduleSteps({ student, termName, statusLabel, scheduleId, here, scheduleStatus, courseCount, groupsComplete, isCoordinator, compact = false, lockedAll = null, readOnly = false }) {
  const state = lockedAll ? { current: -1, done: [false, false, false], locked: [lockedAll, lockedAll, lockedAll] } : scheduleSteps({ scheduleStatus, courseCount, groupsComplete });
  const links = scheduleStepLinks({ studentId: student?._id, scheduleId, isCoordinator });
  return (
    <section className={`m09-ss${compact ? ' is-compact' : ''}`} aria-label={`${student?.fullName ?? 'Student'}'s schedule steps`}>
      {!compact && (
      <div className="m09-ss__line">
        <strong>{`${student?.fullName ?? 'Student'}'s schedule`}</strong>
        {termName && <span className="m09-ss__term">{`· ${termName}`}</span>}
        {statusLabel && <StatusBadge status={statusLabel} />}
      </div>
      )}
      <ol className="m09-ss__steps">
        {STEP_LABELS.map((label, i) => {
          const done = state.done[i];
          const locked = state.locked[i];
          const cls = ['m09-ss__step', done && 'is-done', i === here && 'is-here', locked && 'is-locked'].filter(Boolean).join(' ');
          const inner = (
            <>
              <span className="m09-ss__dot" aria-hidden="true">
                {done ? <Icon name="check" size={13} strokeWidth={2.6} /> : i + 1}
              </span>
              <span className="m09-ss__label">{label}</span>
              {done && <span className="ot-sr-only"> (done)</span>}
            </>
          );
          return (
            <Fragment key={label}>
              {i > 0 && (
                <li className="m09-ss__sep" aria-hidden="true">
                  <Icon name="chevRight" size={14} />
                </li>
              )}
              <li className={cls} aria-current={i === here ? 'step' : undefined}>
                {locked ? (
                  <span className="m09-ss__link" aria-disabled="true" title={locked ?? undefined}>
                    {inner}
                  </span>
                ) : i === here || readOnly ? (
                  <span className="m09-ss__link">{inner}</span>
                ) : (
                  <Link className="m09-ss__link" to={links[i]}>
                    {inner}
                  </Link>
                )}
              </li>
            </Fragment>
          );
        })}
      </ol>
    </section>
  );
}
