import { useEffect, useState } from 'react';
import api, { errorMessage } from '../../../api/client';
import { Alert, EmptyState, Spinner } from '../../../components/ui';
import WeekGrid from '../../m08-templates/components/WeekGrid';
import { toWeekSessions } from '../schedule';

/**
 * A student's weekly schedule for staff (Module 9, req 31): used in the Schedule tab of the Student details page.
 * Calls GET /api/schedules/student/:studentId (advisors, coordinators, admins).
 */
export default function StudentWeekSchedule({ studentId }) {
  const [schedule, setSchedule] = useState(undefined); // undefined = loading, null = none
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    setSchedule(undefined);
    setError('');
    api
      .get(`/schedules/student/${studentId}`)
      .then(({ data }) => alive && setSchedule(data.data ?? null))
      .catch((err) => alive && setError(errorMessage(err)));
    return () => {
      alive = false;
    };
  }, [studentId]);

  if (error) return <Alert tone="danger" title="Could not load the schedule">{error}</Alert>;
  if (schedule === undefined) return <Spinner />;
  if (!schedule || schedule.courses.length === 0) {
    return (
      <div className="ot-card">
        <EmptyState
          icon="calendar"
          title="No schedule yet"
          description="A normal student gets a schedule once the coordinator assigns them to a study group; an advising student once their advisor publishes it."
        />
      </div>
    );
  }

  return (
    <div className="ot-card">
      <WeekGrid sessions={toWeekSessions(schedule)} showRooms />
    </div>
  );
}
