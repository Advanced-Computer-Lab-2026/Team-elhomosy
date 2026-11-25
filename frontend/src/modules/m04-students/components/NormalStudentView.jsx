import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Badge, Button, EmptyState, Icon, PageHeader, StatusBadge } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import WeekGrid from '../../m08-templates/components/WeekGrid';
import { toWeekSessions } from '../../m09-schedules/schedule';
import { PROBATION_GPA } from '../../m10-academic/recordLabels';
import { formatDate, majorLabel } from '../../m05-advisors/utils';
import { fetchStudentSchedule } from '../api';
import { actionFor } from '../workflow';
import '../../m05-advisors/advising-student.css';

/**
 * A NORMAL student's details page (Module 4 /students/:id, req 9), laid out like the advising student's page
 * (Module 5 AdvisingStudentView, same styles) with only what applies to a normal student:
 *   header        name, workflow status (or "No schedule yet"), On probation, "Updated …"
 *   blocking box  only when something is blocking: the step, and the Coordinator's action for it (e.g. Assign group)
 *   Student       Student ID · Email · Program · Study group
 *   Academic standing   GPA · Completed
 *   Weekly schedule (req 31)
 * No advisor, advising reason, preferences, allowance or bachelor rows: those are for advising students.
 */
function Row({ label, value, rest, tone }) {
  return (
    <div className="m05-sd-row">
      <dt>{label}</dt>
      <dd>
        <span className={`m05-sd-row__value${tone ? ` is-${tone}` : ''}`}>
          {value ?? '—'}
          {rest && <span className="m05-sd-row__rest">{` · ${rest}`}</span>}
        </span>
      </dd>
    </div>
  );
}

export default function NormalStudentView({ student, back, isCoordinator }) {
  const [schedule, setSchedule] = useState(undefined); // undefined = loading, null = none
  const [scheduleError, setScheduleError] = useState('');

  useEffect(() => {
    let alive = true;
    setSchedule(undefined);
    setScheduleError('');
    fetchStudentSchedule(student._id)
      .then((s) => alive && setSchedule(s))
      .catch((err) => alive && setScheduleError(errorMessage(err)));
    return () => {
      alive = false;
    };
  }, [student._id]);

  const wf = student.workflow ?? {};
  const onProbation = student.academicStanding === 'probation';
  const sessions = schedule ? toWeekSessions(schedule) : [];
  const courseCount = schedule?.courses?.length ?? 0;
  const credits = (schedule?.courses ?? []).reduce((n, c) => n + (c.credits || 0), 0);
  const action = actionFor(student, isCoordinator);

  return (
    <div className="m05-sd">
      {back}
      <PageHeader
        className="m05-sd-head"
        title={student.fullName}
        subtitle={
          <span className="m05-sd-status">
            {wf.status ? <StatusBadge status={wf.status} /> : <Badge tone="neutral">No schedule yet</Badge>}
            {onProbation && <span className="m05-sd-pill">On probation</span>}
            {wf.updatedAt && <span className="m05-sd-muted">{`Updated ${formatDate(wf.updatedAt)}`}</span>}
          </span>
        }
      />

      <section className="m05-sd-card">
        {wf.blockingStep && (
          <div className={`m05-sd-block${action ? '' : ' is-neutral'}`}>
            <div className="m05-sd-block__text">
              <span className="m05-sd-block__label">Blocking step</span>
              <strong className="m05-sd-block__step">{wf.blockingStep}</strong>
            </div>
            {action?.to && (
              <Button variant="primary" as={Link} to={action.to}>
                {action.label}
              </Button>
            )}
          </div>
        )}

        <div className="m05-sd-lists">
          <section aria-labelledby="m04-ns-student">
            <h2 id="m04-ns-student" className="m05-sd-h2">
              Student
            </h2>
            <dl className="m05-sd-dl">
              <Row label="Student ID" value={<span className="ot-mono">{student.studentId}</span>} />
              <Row
                label="Email"
                value={
                  <a href={`mailto:${student.email}`} className="m05-sd-mail" title={student.email}>
                    <Icon name="mail" size={14} />
                    {student.email}
                  </a>
                }
              />
              <Row label="Program" value={[student.faculty, majorLabel(student.major), `semester ${student.currentSemester}`].filter(Boolean).join(' · ')} />
              <Row label="Study group" value={student.studyGroup || 'Not in a group yet'} tone={student.studyGroup ? null : 'warning'} />
            </dl>
          </section>

          <section aria-labelledby="m04-ns-academic">
            <h2 id="m04-ns-academic" className="m05-sd-h2">
              Academic standing
            </h2>
            <dl className="m05-sd-dl">
              <Row
                label="GPA"
                value={student.gpa != null ? Number(student.gpa).toFixed(2) : '—'}
                tone={onProbation ? 'danger' : null}
                rest={onProbation ? `on probation (${PROBATION_GPA.toFixed(2)} or worse)` : 'clear of probation'}
              />
              <Row label="Completed" value={student.completedHours != null ? `${student.completedHours} credit hours` : '—'} />
            </dl>
          </section>
        </div>

        <section className="m05-sd-week" aria-labelledby="m04-ns-week">
          <div className="m05-sd-week__head">
            <h2 id="m04-ns-week" className="m05-sd-h2">
              Weekly schedule
            </h2>
            {sessions.length > 0 && (
              <span className="m05-sd-muted">
                {[`${courseCount} course${courseCount === 1 ? '' : 's'}`, `${credits} credit hours`, schedule.term?.name].filter(Boolean).join(' · ')}
              </span>
            )}
          </div>
          {scheduleError && <Alert tone="danger" title="Could not load the schedule">{scheduleError}</Alert>}
          {!scheduleError && schedule === undefined && <span className="m05-sd-skel" style={{ width: '100%', height: 300, borderRadius: 16 }} />}
          {!scheduleError && schedule !== undefined && sessions.length === 0 && (
            <EmptyState
              icon="calendar"
              title="No schedule yet"
              description="The student gets their schedule once they're placed in a study group."
            />
          )}
          {!scheduleError && sessions.length > 0 && (
            <div className="m05-sd-grid">
              <WeekGrid sessions={sessions} showRooms />
            </div>
          )}
        </section>
      </section>
    </div>
  );
}
