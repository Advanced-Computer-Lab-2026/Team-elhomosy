import { useEffect, useState } from 'react';
import { Card, CardHeader, Badge, EmptyState, Alert, Spinner } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import WeekGrid from '../../m08-templates/components/WeekGrid';
import { toWeekSessions } from '../../m09-schedules/schedule';
import { fetchStudentSchedule } from '../api';

const STATUS_LABELS = { draft: 'Draft', review: 'Ready for review', ready_for_review: 'Ready for review', processed: 'Processed' };
const STATUS_TONES = { draft: 'warning', processed: 'success' };

/** What to say when the student has no schedule yet (wording depends on how this student gets one). */
const EMPTY = {
  normal: {
    title: 'No schedule assigned yet',
    description: 'This student gets their schedule once the coordinator assigns them to a study group.',
  },
  advising: {
    title: 'Schedule not uploaded yet',
    description: "The advisor has not uploaded this student's schedule yet. It will appear here once it is ready.",
  },
};

/**
 * Req 31 for staff: a student's current weekly schedule on the student details page (normal AND advising students).
 * Staff may see drafts too (the API decides). The grid shows rooms and marks the days off.
 */
export default function StudentScheduleCard({ student, compact = false, action = null, allowance = null }) {
  const [schedule, setSchedule] = useState(undefined); // undefined = loading, null = none
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    setSchedule(undefined);
    setError('');
    fetchStudentSchedule(student._id)
      .then((s) => alive && setSchedule(s))
      .catch((err) => alive && setError(errorMessage(err)));
    return () => {
      alive = false;
    };
  }, [student._id]);

  const sessions = schedule ? toWeekSessions(schedule) : [];
  const hasSchedule = sessions.length > 0;
  const status = schedule?.status;
  const credits = (schedule?.courses ?? []).reduce((sum, c) => sum + (c.credits || 0), 0);
  const empty = EMPTY[student.studentType] ?? EMPTY.normal;

  // compact: a tight grid that still shows rooms, with one header line.
  //  - normal students: "Weekly schedule" left, "term · N courses · N credit hours" right; status only when not Processed
  //  - with `allowance` (advising students, Coordinator view): "Weekly schedule · status · term · N courses" left, and on
  //    the right the hours used against the allowance, then `action` (e.g. Processing history, Review draft schedule)
  if (compact) {
    const statusBadge = status && (allowance || status !== 'processed') && (
      <Badge tone={STATUS_TONES[status] ?? 'info'}>{STATUS_LABELS[status] ?? status}</Badge>
    );
    const cap = allowance?.creditAllowance;
    return (
      <Card className="m04-sched">
        <div className="m04-sched__head">
          {allowance ? (
            <>
              <div className="m04-sched__left">
                <h2 className="m04-sched__title">Weekly schedule</h2>
                {hasSchedule && statusBadge}
                {hasSchedule && (
                  <span className="m04-sched__meta">
                    {schedule.term?.name && <>{schedule.term.name} · </>}
                    {schedule.courses.length} course{schedule.courses.length === 1 ? '' : 's'}
                  </span>
                )}
              </div>
              <div className="m04-sched__right">
                {cap != null && (
                  <span className={`m04-meter${credits > cap ? ' is-over' : ''}`}>
                    <span>
                      <b>{credits} h</b> of {cap} h allowance
                    </span>
                    <span className="m04-meter__track">
                      <span style={{ width: `${Math.min(100, cap ? (credits / cap) * 100 : 0)}%` }} />
                    </span>
                    {allowance.onProbation && allowance.standardAllowance != null && (
                      <span className="m04-meter__note">{allowance.standardAllowance} h reduced by 25% for probation</span>
                    )}
                  </span>
                )}
                {action}
              </div>
            </>
          ) : (
            <>
              <h2 className="m04-sched__title">Weekly schedule</h2>
              {hasSchedule && (
                <span className="m04-sched__meta">
                  {schedule.term?.name && <>{schedule.term.name} · </>}
                  <b>
                    {schedule.courses.length} course{schedule.courses.length === 1 ? '' : 's'} · {credits} credit hours
                  </b>
                  {statusBadge}
                </span>
              )}
            </>
          )}
        </div>
        {error && <Alert tone="danger" title="Could not load the schedule">{error}</Alert>}
        {!error && schedule === undefined && <Spinner />}
        {!error && schedule !== undefined && !hasSchedule && <EmptyState icon="calendar" title={empty.title} description={empty.description} />}
        {!error && hasSchedule && <WeekGrid sessions={sessions} compact showRooms rowHeight={60} />}
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader
        title="Weekly schedule"
        icon="calendar"
        action={
          hasSchedule && status ? (
            <span className="ot-row" style={{ gap: 'var(--space-2)' }}>
              {action}
              <Badge tone={STATUS_TONES[status] ?? 'info'}>{STATUS_LABELS[status] ?? status}</Badge>
            </span>
          ) : (
            action
          )
        }
      />
      {error && <Alert tone="danger" title="Could not load the schedule">{error}</Alert>}
      {!error && schedule === undefined && <Spinner />}
      {!error && schedule !== undefined && !hasSchedule && <EmptyState icon="calendar" title={empty.title} description={empty.description} />}
      {!error && hasSchedule && (
        <div className="ot-col" style={{ gap: 'var(--space-3)' }}>
          <WeekGrid sessions={sessions} showRooms />
          <div className="ot-row ot-muted" style={{ gap: 'var(--space-5)', fontSize: 13, flexWrap: 'wrap' }}>
            <span>
              {schedule.courses.length} course{schedule.courses.length === 1 ? '' : 's'} · {credits} credit hours
            </span>
            {schedule.term?.name && <span>{schedule.term.name}</span>}
          </div>
        </div>
      )}
    </Card>
  );
}
