import { useEffect, useState } from 'react';
import { Alert, EmptyState, Spinner } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import WeekGrid from '../../m08-templates/components/WeekGrid';
import { fetchStudentSchedule } from '../../m04-students/api';
import { toWeekSessions } from '../schedule';

/**
 * A student's current weekly schedule as a compact grid, for the detail of a finished request (slot change,
 * course removal): it shows the week as it is now, after the decision.
 *   <StudentWeekGrid studentId={student._id} />
 */
export default function StudentWeekGrid({ studentId }) {
  const [schedule, setSchedule] = useState(undefined); // undefined = loading, null = none
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    setSchedule(undefined);
    setError('');
    fetchStudentSchedule(studentId)
      .then((s) => alive && setSchedule(s))
      .catch((err) => alive && setError(errorMessage(err)));
    return () => {
      alive = false;
    };
  }, [studentId]);

  const sessions = schedule ? toWeekSessions(schedule) : [];
  if (error) return <Alert tone="danger" title="Could not load the schedule">{error}</Alert>;
  if (schedule === undefined) return <Spinner />;
  if (sessions.length === 0) return <EmptyState icon="calendar" title="No schedule yet" description="This student has no schedule this term." />;
  return (
    <div style={{ overflowX: 'auto' }}>
      <WeekGrid sessions={sessions} compact rowHeight={38} />
    </div>
  );
}
