import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import { Icon, StatusBadge } from '../../../components/ui';
import '../student-steps.css';

/**
 * The advising scheduling journey for ONE student, at the top of its three pages:
 *   1 Choose courses (Module 6 draft page) › 2 Assign groups (Module 7) › 3 Review & process (Module 9)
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

/** The three pages of this student (the Coordinator's step-1 page lives under /students). */
export function scheduleStepLinks({ studentId, scheduleId, isCoordinator }) {
  return [
    isCoordinator ? `/students/${studentId}/draft-schedule` : `/advising-students/${studentId}/draft-schedule`,
    scheduleId ? `/assign-groups?schedule=${scheduleId}` : null,
    scheduleId ? `/advising-schedules/${scheduleId}` : null,
  ];
}

/** The page of the step the student is on now (e.g. the "Schedule" button on the student's page). */
export function currentStepLink(args) {
  const steps = scheduleSteps(args);
  const links = scheduleStepLinks(args);
  return links[steps.current] ?? links[0];
}

/** "Advising students › Ali Ashraf › Choose courses" (Students for the Coordinator). */
export function studentStepCrumbs({ student, isCoordinator, step }) {
  const base = isCoordinator ? { label: 'Students', to: '/students' } : { label: 'Advising students', to: '/advising-students' };
  return [base, { label: student?.fullName ?? 'Student', to: student?._id ? `${base.to}/${student._id}` : undefined }, { label: STEP_LABELS[step] }];
}

/**
 * student { _id, fullName } · termName · statusLabel (shown as a StatusBadge) · scheduleId · here (0-2: this page)
 * scheduleStatus / courseCount / groupsComplete -> the state (see scheduleSteps) · isCoordinator
 * compact: only the steps (no name / status line), e.g. inside a pane whose header already shows the student
 */
export default function StudentScheduleSteps({ student, termName, statusLabel, scheduleId, here, scheduleStatus, courseCount, groupsComplete, isCoordinator, compact = false }) {
  const state = scheduleSteps({ scheduleStatus, courseCount, groupsComplete });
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
          const cls = ['m09-ss__step', done && 'is-done', i === state.current && !done && 'is-current', i === here && 'is-here', locked && 'is-locked'].filter(Boolean).join(' ');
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
                {locked || !links[i] ? (
                  <span className="m09-ss__link" aria-disabled="true" title={locked ?? undefined}>
                    {inner}
                  </span>
                ) : i === here ? (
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
