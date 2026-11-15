import { Link } from 'react-router-dom';
import { Card, CardHeader, Stat, Button, Badge, EmptyState, Avatar } from '../../components/ui';
import api from '../../api/client';
import useLoad from './useLoad';
import { CardState, DashboardHeader, DeadlineReminderCard, TermCard } from './widgets';
import PendingWorkPage from '../../modules/m01-auth/pages/PendingWorkPage';
import { NAV_BY_ROLE, ROLES } from '../../config/navigation';

// The Requests inbox queues and their pending counts (the same counts as the inbox tabs)
const REQUEST_TABS = NAV_BY_ROLE[ROLES.COORDINATOR].filter((i) => i.count);

/**
 * Coordinator Home (journey 13 "What's waiting on me?"): the requests waiting in each queue (each count opens it),
 * who still needs an advisor, the term's deadlines, the pending-work dashboard (req 122) and the advisors' workload.
 */
export default function CoordinatorDashboard({ user }) {
  const students = useLoad(() => api.get('/advisors/students', { params: { limit: 100 } }).then((r) => r.data), []);
  const advisors = useLoad(() => api.get('/advisors', { params: { inSystem: 'true', limit: 100 } }).then((r) => r.data), []);
  const inbox = useLoad(
    () => Promise.all(REQUEST_TABS.map((t) => t.count().catch(() => null))),
    []
  );
  const templates = useLoad(() => api.get('/templates', { params: { limit: 1 } }).then((r) => r.data), []);

  const all = students.data?.items ?? [];
  const unassigned = all.filter((s) => !s.advisor);
  const advisorList = [...(advisors.data?.items ?? [])].sort((a, b) => b.assignedCount - a.assignedCount);
  const maxLoad = Math.max(1, ...advisorList.map((a) => a.assignedCount));

  return (
    <>
      <DashboardHeader user={user} roleLabel="Coordinator" />

      <div className="dash-stats">
        <Stat label="Advising students" value={students.data?.total ?? '—'} icon="users" />
        <Stat
          label="Without an advisor"
          value={students.data ? unassigned.length : '—'}
          icon="alert"
          hint={unassigned.length ? 'Need an advisor assigned' : 'Everyone is assigned'}
        />
        <Stat label="Advisors in the system" value={advisors.data?.total ?? '—'} icon="userPlus" />
        <Stat label="Schedule templates" value={templates.data?.total ?? '—'} icon="grid" hint={templates.data?.term?.name} />
      </div>

      <Card>
        <CardHeader title="Waiting on you" icon="inArrow" />
        <div className="ot-row" style={{ flexWrap: 'wrap', gap: 'var(--space-2)' }}>
          {REQUEST_TABS.map((t, i) => (
            <Button key={t.to} as={Link} to={t.to} size="sm" variant={inbox.data?.[i] ? 'primary' : 'secondary'}>
              {`${t.label}: ${inbox.data?.[i] ?? '—'}`}
            </Button>
          ))}
        </div>
      </Card>

      <div className="dash-row">
          <Card>
            <CardHeader
              title="Students without an advisor"
              icon="alert"
              action={
                unassigned.length > 0 && (
                  <Button as={Link} to="/students?type=advising&advisor=none" size="sm" variant="primary" icon="userPlus">
                    Assign advisors
                  </Button>
                )
              }
            />
            <CardState loading={students.loading} error={students.error}>
              {unassigned.length === 0 ? (
                <EmptyState icon="checkCircle" title="Every advising student has an advisor" />
              ) : (
                <div className="dash-list">
                  {unassigned.slice(0, 6).map((s) => (
                    <Link key={s._id} to={`/students/${s._id}`} className="ot-listitem">
                      <Avatar name={s.fullName} size={34} />
                      <span className="ot-listitem__body">
                        <span className="ot-listitem__title">{s.fullName}</span>
                        <span className="ot-listitem__sub">
                          {s.studentId} · {s.major === 'UNDECLARED' ? 'Undeclared' : s.major} · Semester {s.currentSemester}
                        </span>
                      </span>
                      <Badge tone="warning">Unassigned</Badge>
                    </Link>
                  ))}
                </div>
              )}
            </CardState>
          </Card>
          <TermCard show={['advising', 'swap']} />
      </div>

      {/* Req 121: every advising schedule still open before the deadline, and the automatic reminders */}
      <div className="dash-row dash-row--full">
        <DeadlineReminderCard showAdvisor />
      </div>

      <div className="dash-row dash-row--full">
        <Card>
          <PendingWorkPage embedded />
        </Card>
      </div>

      <div className="dash-row dash-row--full">
          <Card>
            <CardHeader title="Advisor workload" icon="users" />
            <CardState loading={advisors.loading} error={advisors.error}>
              {advisorList.length === 0 ? (
                <EmptyState icon="userPlus" title="No advisors in the advising system yet" />
              ) : (
                <div>
                  {advisorList.map((a) => (
                    <div key={a._id} className="dash-workload">
                      <span className="dash-workload__name" title={a.email}>
                        {a.fullName}
                      </span>
                      <span className="ot-cap">
                        <span className="ot-cap__track">
                          <span className="ot-cap__fill" style={{ width: `${(a.assignedCount / maxLoad) * 100}%` }} />
                        </span>
                        <span className="ot-cap__text">
                          {a.assignedCount} student{a.assignedCount === 1 ? '' : 's'}
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardState>
          </Card>
      </div>
    </>
  );
}
