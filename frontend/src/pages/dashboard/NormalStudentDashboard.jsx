import { Card, CardHeader, Stat, StatusBadge, EmptyState, Tag, Badge } from '../../components/ui';
import api from '../../api/client';
import { GUC_SLOTS } from '../../constants/enums';
import useLoad from './useLoad';
import { CardState, DashboardHeader, TermCard } from './widgets';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const slotTime = (n) => {
  const s = GUC_SLOTS.find((x) => x.slot === n);
  return s ? `${s.start}–${s.end}` : '—';
};

/** Normal student: today's classes and a summary of the week, plus the swap deadline. */
export default function NormalStudentDashboard({ user }) {
  const profile = useLoad(() => api.get('/profile').then((r) => r.data.profile), []);
  const schedule = useLoad(() => api.get('/schedules/me').then((r) => r.data.data), []);

  const courses = schedule.data?.courses ?? [];
  const sessions = courses.flatMap((c) => c.slots.map((sl) => ({ ...sl, courseCode: c.courseCode, courseName: c.courseName })));
  const today = WEEKDAYS[new Date().getDay()];
  const todays = sessions.filter((x) => x.day === today).sort((a, b) => (a.slot ?? 9) - (b.slot ?? 9));
  const campusDays = new Set(sessions.map((x) => x.day)).size;
  const status = profile.data?.student?.scheduleStatus;

  return (
    <>
      <DashboardHeader user={user} roleLabel="Normal student" />

      <div className="dash-stats">
        <Stat label="Courses this term" value={schedule.data ? courses.length : '—'} icon="book" />
        <Stat label="Classes per week" value={schedule.data ? sessions.length : '—'} icon="clock" />
        <Stat label="Days on campus" value={schedule.data ? campusDays : '—'} icon="calendar" hint={schedule.data ? `${6 - campusDays} days off` : undefined} />
        <Stat label="Schedule status" value={status ? <StatusBadge status={status} /> : '—'} icon="layers" />
      </div>

      <div className="dash-row">
          <Card>
            <CardHeader title={`Today · ${today}`} icon="clock" action={todays.length ? <Badge tone="info">{todays.length} classes</Badge> : null} />
            <CardState loading={schedule.loading} error={schedule.error}>
              {today === 'Friday' ? (
                <EmptyState icon="moon" title="It's Friday" description="No classes today. Enjoy your weekend." />
              ) : todays.length === 0 ? (
                <EmptyState icon="checkCircle" title="No classes today" description="Today is one of your days off." />
              ) : (
                <div className="ot-col" style={{ gap: 8 }}>
                  {todays.map((x, i) => (
                    <div key={i} className="dash-class">
                      <span className="dash-class__time">{slotTime(x.slot)}</span>
                      <span className="ot-col" style={{ gap: 2, minWidth: 0 }}>
                        <span className="dash-class__name">
                          {x.courseCode} · {x.courseName}
                        </span>
                        <span className="dash-meta">Room {x.room}</span>
                      </span>
                      <Tag>{x.type === 'lecture' ? 'Lecture' : x.type === 'tutorial' ? 'Tutorial' : 'Lab'}</Tag>
                    </div>
                  ))}
                </div>
              )}
            </CardState>
          </Card>
          <TermCard show={['swap']} />
      </div>
    </>
  );
}
