import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import api, { errorMessage } from '../../../api/client';
import { PageHeader, Card, CardHeader, Stat, Badge, EmptyState, Alert, Spinner, Icon } from '../../../components/ui';
import { useAuth } from '../../../context/AuthContext';
import WeekGrid from '../../m08-templates/components/WeekGrid';
import '../courses.css';

const TYPE_ORDER = ['lecture', 'tutorial', 'lab'];
const TYPE_LABELS = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };
const TYPE_ICONS = { lecture: 'users', tutorial: 'book', lab: 'grid' };
const LIST = { label: 'Registered courses', to: '/my-courses' };

/**
 * MODULE 9, req 33: one of my registered courses with its assigned lecture, tutorial and lab groups
 * (days, times, rooms, instructors) from GET /api/schedules/me/courses/:courseId.
 * Without a visible schedule (an advising student before their advisor uploads it) there are no groups yet,
 * so the page says the schedule is not uploaded yet. The breadcrumb (no back button) leads back to Registered courses.
 */
export default function CourseDetailPage() {
  const { courseId } = useParams();
  const { user } = useAuth();
  const isAdvising = user?.student?.studentType === 'advising';
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    setData(null);
    setError('');
    api
      .get(`/schedules/me/courses/${courseId}`)
      .then(({ data: res }) => alive && setData(res.data))
      .catch((err) => alive && setError(errorMessage(err)));
    return () => {
      alive = false;
    };
  }, [courseId]);

  if (error) {
    return (
      <>
        <PageHeader title="Course" breadcrumbs={[LIST, { label: 'Course' }]} />
        <Alert tone="danger" title="Could not load this course">
          {error}
        </Alert>
      </>
    );
  }
  if (!data) return <Spinner />;

  const { course, offering } = data;
  const groups = [...(data.assignedGroups ?? [])].sort((a, b) => TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type));
  const sessions = groups.flatMap((g) =>
    g.sessions.map((s) => ({ ...s, code: course.code, name: course.name, type: g.type, color: TYPE_ORDER.indexOf(g.type) })),
  );
  const instructors = offering?.instructors?.length ? offering.instructors.join(', ') : 'To be announced';

  return (
    <>
      <PageHeader
        title={course.name}
        subtitle={`${course.code}${course.creditHours != null ? ` · ${course.creditHours} credit hours` : ''}`}
        breadcrumbs={[LIST, { label: course.code }]}
      />

      {groups.length > 0 && (
        <div className="m09-stats">
          <Stat label="Credit hours" value={course.creditHours ?? '—'} icon="layers" />
          <Stat
            label="Weekly sessions"
            value={sessions.length}
            icon="clock"
            hint={groups.length ? groups.map((g) => TYPE_LABELS[g.type]).join(' · ') : undefined}
          />
          <Stat label="Instructors" value={offering?.instructors?.length ?? 0} icon="user" hint={offering ? instructors : undefined} />
        </div>
      )}

      {groups.length === 0 ? (
        <Card>
          <EmptyState
            icon="calendar"
            title="Schedule not uploaded yet"
            description={
              isAdvising
                ? 'Your advisor has not uploaded your schedule yet. The lecture, tutorial and lab times and rooms for this course will appear here once it is ready.'
                : 'You have no groups for this course yet. Its lecture, tutorial and lab times will appear here once you are assigned to a study group.'
            }
          />
        </Card>
      ) : (
        <>
          <div className="m09-detail-grid">
            {groups.map((g) => (
              <Card key={g._id ?? `${g.type}-${g.groupNumber}`} className="m09-group">
                <CardHeader
                  title={TYPE_LABELS[g.type] ?? g.type}
                  icon={TYPE_ICONS[g.type] ?? 'calendar'}
                  action={
                    <Badge tone="info" dot={false}>
                      Group {g.groupNumber}
                    </Badge>
                  }
                />
                {g.sessions.map((s) => (
                  <div key={`${s.day}-${s.startTime}`} className="m09-session">
                    <span className="m09-session__day">{s.day.slice(0, 3)}</span>
                    <span className="m09-session__time">
                      {s.startTime} – {s.endTime}
                    </span>
                    <span className="m09-session__room">
                      <Icon name="pin" size={12} /> {s.room}
                    </span>
                  </div>
                ))}
              </Card>
            ))}
          </div>

          <Card>
            <CardHeader title="This course in my week" icon="calendar" />
            <WeekGrid sessions={sessions} showRooms />
          </Card>
        </>
      )}
    </>
  );
}
