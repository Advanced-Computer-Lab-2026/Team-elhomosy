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
export default function StudentScheduleCard({ student }) {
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

  return (
    <Card>
      <CardHeader
        title="Weekly schedule"
        icon="calendar"
        action={hasSchedule && status ? <Badge tone={STATUS_TONES[status] ?? 'info'}>{STATUS_LABELS[status] ?? status}</Badge> : null}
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
