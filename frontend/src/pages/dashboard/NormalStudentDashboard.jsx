import { Link } from 'react-router-dom';
import { Card, CardHeader, Stat, StatusBadge, EmptyState, Tag, Badge, Button, KeyValue } from '../../components/ui';
import api from '../../api/client';
import { GUC_SLOTS } from '../../constants/enums';
import useLoad from './useLoad';
import { CardState, DashboardHeader, TermCard } from './widgets';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const slotTime = (n) => {
  const s = GUC_SLOTS.find((x) => x.slot === n);
  return s ? `${s.start}–${s.end}` : '—';
};

/**
 * Normal student Home (journeys 01-02): today's classes, a summary of the week, the swap deadline and the status of
 * my swap request (or the requests I could accept).
 */
export default function NormalStudentDashboard({ user }) {
  const profile = useLoad(() => api.get('/profile').then((r) => r.data.profile), []);
  const schedule = useLoad(() => api.get('/schedules/me').then((r) => r.data.data), []);
  const swaps = useLoad(() => api.get('/templates/swap-requests/me').then((r) => r.data), []);
  const offers = useLoad(() => api.get('/templates/swap-requests/available').then((r) => r.data.items?.length ?? 0), []);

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
          <div className="ot-col">
            <SwapCard swaps={swaps} offers={offers.data ?? 0} />
            <TermCard show={['swap']} />
          </div>
      </div>
    </>
  );
}

/** Req 38: my latest swap request and its status, or what I can do instead (req 35, 36). */
function SwapCard({ swaps, offers }) {
  const latest = swaps.data?.items?.[0];
  const open = swaps.data?.hasOpenRequest;
  const groups = (list) => list.map((g) => g.studyGroup ?? `Group ${g.groupNumber}`).join(', ');
  return (
    <Card>
      <CardHeader
        title="My swap request"
        icon="swap"
        action={
          <Button as={Link} to="/swap-groups" size="sm" variant={offers > 0 && !open ? 'primary' : 'secondary'}>
            {open ? 'View request' : 'Swap group'}
          </Button>
        }
      />
      <CardState loading={swaps.loading} error={swaps.error}>
        {latest ? (
          <div className="ot-col" style={{ gap: 8 }}>
            <KeyValue label="Status" value={<StatusBadge status={latest.status} />} />
            <KeyValue label="Wanted groups" value={groups(latest.desiredGroups)} />
          </div>
        ) : (
          <EmptyState icon="swap" title="No swap request" description="Ask to move to a group with exactly your courses." />
        )}
        {offers > 0 && (
          <Badge tone="info">
            {offers} swap request{offers === 1 ? '' : 's'} you can accept
          </Badge>
        )}
      </CardState>
    </Card>
  );
}
