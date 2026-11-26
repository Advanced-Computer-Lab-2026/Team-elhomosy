import { useEffect, useState } from 'react';
import { Navigate, useLocation, useParams } from 'react-router-dom';
import { Spinner } from '../../../components/ui';
import { fetchAdvisingSchedule } from '../../m09-schedules/advisingSchedules';

/**
 * Old advising-scheduling URLs (bookmarks, notifications, other pages) -> the student's schedule journey
 * (/advising-students/:id/schedule/courses | groups | review).
 *   /advising-students/:studentId/draft-schedule, /students/:studentId/draft-schedule -> .../schedule/courses
 *   /advising-students/:id/preferences                                              -> .../courses?preferences=1 (opens the student's preferences)
 *   /assign-groups?schedule|open|draft=<scheduleId>                                  -> .../schedule/groups
 *   /assign-groups                                                                   -> /advising-students?status=needs-action
 *   /advising-schedules/:scheduleId (?reopen=1 kept)                                -> .../schedule/review
 *   /advising-schedules                                                              -> /advising-scheduling
 * A schedule id is turned into its student with the existing GET /schedules/advising-schedules/:id.
 */

/** /advising-students/:studentId/draft-schedule, /students/:studentId/draft-schedule, /advising-students/:id/preferences */
export function ToCoursesStep() {
  const { studentId, id } = useParams();
  return <Navigate replace to={`/advising-scheduling/${studentId ?? id}/courses`} />;
}

/** /advising-students/:id/preferences -> the student's journey with their preferences open (req 58) */
export function ToPreferences() {
  const { id } = useParams();
  return <Navigate replace to={`/advising-scheduling/${id}/courses?preferences=1`} />;
}

/** /advising-students/:id/schedule/:step (the journey's old URL) -> /advising-scheduling/:id/:step, the ONE journey URL */
export function ToWorkspace() {
  const { id, step } = useParams();
  const { search } = useLocation();
  return <Navigate replace to={`/advising-scheduling/${id}/${step ?? 'courses'}${search}`} />;
}

/** A schedule id -> its student's step page; while looking it up, a spinner; if it fails, the list. */
function ScheduleToStep({ scheduleId, step, keep = '' }) {
  const [to, setTo] = useState(null);
  useEffect(() => {
    let alive = true;
    fetchAdvisingSchedule(scheduleId)
      .then(({ schedule }) => alive && setTo(schedule?.student?._id ? `/advising-scheduling/${schedule.student._id}/${step}${keep}` : '/advising-students'))
      .catch(() => alive && setTo('/advising-students'));
    return () => {
      alive = false;
    };
  }, [scheduleId, step, keep]);
  return to ? <Navigate replace to={to} /> : <Spinner />;
}

/** /assign-groups (?schedule=, ?open=, ?draft=) */
export function FromAssignGroups() {
  const params = new URLSearchParams(useLocation().search);
  const id = params.get('schedule') ?? params.get('open') ?? params.get('draft');
  if (!id) return <Navigate replace to="/advising-students?status=needs-action" />;
  return <ScheduleToStep scheduleId={id} step="groups" />;
}

/** /advising-schedules/:id (?reopen=1 kept) */
export function FromAdvisingSchedule() {
  const { id } = useParams();
  const reopen = new URLSearchParams(useLocation().search).get('reopen') === '1';
  return <ScheduleToStep scheduleId={id} step="review" keep={reopen ? '?reopen=1' : ''} />;
}
