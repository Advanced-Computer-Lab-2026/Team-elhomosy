import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorMessage } from '../../../api/client';
import { PageHeader, Stat, Card, EmptyState, Alert, Spinner, Button, Icon } from '../../../components/ui';
import { useAuth } from '../../../context/AuthContext';
import '../courses.css';

const TYPE_ORDER = ['lecture', 'tutorial', 'lab'];
const TYPE_SHORT = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };

/**
 * MODULE 9, req 32: my registered courses this term, the credit hours of each and my total.
 * Courses come from GET /api/schedules/me/courses: the courses of my visible schedule, or, while there is none yet
 * (an advising student before their advisor uploads the schedule), my in-progress courses (Module 10's records),
 * the same list as Academic history -> Current. Each course opens its details (req 33).
 */
export default function RegisteredCoursesPage() {
  const { user } = useAuth();
  const isAdvising = user?.student?.studentType === 'advising';
  const [data, setData] = useState(null); // { items, total, hasSchedule, term }
  const [typesByCourse, setTypesByCourse] = useState({}); // courseId -> ['lecture', 'tutorial', ...]
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    api
      .get('/schedules/me/courses')
      .then(({ data: res }) => {
        if (!alive) return;
        setData(res);
        if (!res.hasSchedule) return;
        // Which session types each course has (shown on its card).
        api
          .get('/schedules/me')
          .then(({ data: s }) => {
            if (!alive || !s.data) return;
            const map = {};
            for (const c of s.data.courses) map[String(c.courseId)] = TYPE_ORDER.filter((t) => c.slots.some((sl) => sl.type === t));
            setTypesByCourse(map);
          })
          .catch(() => {}); // the cards still show without the session types
      })
      .catch((err) => alive && setError(errorMessage(err)));
    return () => {
      alive = false;
    };
  }, []);

  const courses = data?.items ?? [];
  const totalCredits = courses.reduce((sum, c) => sum + (c.credits || 0), 0);
  const scheduleReady = Boolean(data?.hasSchedule);
  const updating = Boolean(data?.updating); // req 82: the advisor is updating the schedule, so no course list for now

  return (
    <>
      <PageHeader
        title="Registered courses"
        subtitle={data?.term ? `Your courses for ${data.term}. Open a course to see its lecture, tutorial and lab details.` : 'Your courses this term.'}
        actions={
          <Button icon="calendar" as={Link} to="/my-schedule">
            My schedule
          </Button>
        }
      />

      {error && <Alert tone="danger" title="Could not load your courses">{error}</Alert>}
      {!error && !data && <Spinner />}

      {data && (
        <>
          <div className="m09-stats">
            <Stat label="Registered courses" value={courses.length} icon="book" hint={data.term ?? undefined} />
            <Stat label="Total credit hours" value={totalCredits} icon="layers" hint="Sum of all registered courses" />
            <Stat
              label="Schedule"
              value={scheduleReady ? 'Uploaded' : updating ? 'Being updated' : 'Not uploaded yet'}
              icon={scheduleReady ? 'checkCircle' : 'clock'}
              hint={
                scheduleReady
                  ? 'Lecture, tutorial and lab times are set'
                  : updating
                    ? 'Your advisor is changing it'
                    : isAdvising
                      ? 'Your advisor will upload it'
                      : 'Waiting for your study group'
              }
            />
          </div>

          {updating && (
            <Alert tone="info" title="Your advisor is updating your schedule">
              Your courses and their lecture, tutorial and lab times appear here again once your advisor marks the schedule ready
              for your review.
            </Alert>
          )}

          {!updating && !scheduleReady && courses.length > 0 && (
            <Alert tone="info" title="Your schedule is not uploaded yet">
              {isAdvising
                ? 'These are the courses you are registered for. Your advisor has not uploaded your schedule yet, so lecture, tutorial and lab times will appear once it is ready.'
                : 'These are the courses you are registered for. Lecture, tutorial and lab times will appear once you are assigned to a study group.'}
            </Alert>
          )}

          {updating ? null : courses.length === 0 ? (
            <Card>
              <EmptyState icon="book" title="No registered courses" description="You are not registered for any course this term yet." />
            </Card>
          ) : (
            <>
              <div className="m09-course-grid">
                {courses.map((c, i) => {
                  const tone = (i % 5) + 1;
                  const types = typesByCourse[String(c.courseId)] ?? [];
                  return (
                    <Link
                      key={c.courseId}
                      to={`/my-courses/${c.courseId}`}
                      className="m09-course"
                      style={{
                        '--m09-accent': `var(--course-${tone}-fg)`,
                        '--m09-accent-bg': `var(--course-${tone}-bg)`,
                        '--m09-accent-fg': `var(--course-${tone}-fg)`,
                      }}
                    >
                      <div className="m09-course__top">
                        <span className="m09-course__code">{c.code}</span>
                        <span className="m09-course__credits">
                          <strong>{c.credits}</strong>
                          <span>credit hrs</span>
                        </span>
                      </div>
                      <h3 className="m09-course__name">{c.name}</h3>
                      <div className="m09-course__foot">
                        {types.length > 0 ? (
                          <span className="m09-course__types">
                            {types.map((t) => (
                              <span key={t} className="m09-type">
                                {TYPE_SHORT[t]}
                              </span>
                            ))}
                          </span>
                        ) : (
                          <span>{scheduleReady ? 'No sessions yet' : 'Schedule not uploaded yet'}</span>
                        )}
                        <span className="m09-course__open">
                          Details <Icon name="chevRight" size={14} />
                        </span>
                      </div>
                    </Link>
                  );
                })}
              </div>
              <div className="m09-total">
                <span>
                  <strong>{courses.length}</strong> course{courses.length === 1 ? '' : 's'}
                </span>
                <span>
                  <strong>{totalCredits}</strong> credit hours in total
                </span>
              </div>
            </>
          )}
        </>
      )}
    </>
  );
}
