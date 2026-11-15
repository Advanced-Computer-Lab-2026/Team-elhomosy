import { Link } from 'react-router-dom';
import { Card, CardHeader, Stat, StatusBadge, EmptyState, Avatar, Alert } from '../../components/ui';
import api from '../../api/client';
import useLoad from './useLoad';
import { CardState, DashboardHeader, DeadlineReminderCard, TermCard } from './widgets';

const BUILD_STATUSES = ['Not Started', 'Draft', 'Reopened'];
/** How much a student needs their advisor now: 3 = a request waits, 2 = blocked on the advisor, 1 = to build, 0 = waiting on others. */
function needsMe(s) {
  const wf = s.workflow ?? {};
  if (wf.pendingRequestTypes?.includes('slot_change')) return 3;
  if (/advisor/i.test(wf.blockingStep ?? '')) return 2;
  if (!wf.status || BUILD_STATUSES.includes(wf.status)) return 1;
  return 0;
}

/** Advisor Home: my assigned students, sorted by what needs my action, and where each one is in the workflow. */
export default function AdvisorDashboard({ user }) {
  const mine = useLoad(() => api.get('/advisors/students', { params: { advisor: 'me', limit: 100 } }).then((r) => r.data), []);
  const all = useLoad(() => api.get('/advisors/students', { params: { limit: 1 } }).then((r) => r.data), []);

  // Sorted by "needs my action" (journey 08): open requests first, then schedules I still have to build or that are
  // blocked on the advisor, then the rest; ties by oldest update first.
  const items = [...(mine.data?.items ?? [])].sort((a, b) => needsMe(b) - needsMe(a) || new Date(a.workflow.updatedAt ?? 0) - new Date(b.workflow.updatedAt ?? 0));
  const notStarted = items.filter((s) => !s.workflow.status || s.workflow.status === 'Not Started').length;
  const withRequests = items.filter((s) => s.workflow.pendingRequestTypes?.length).length;

  return (
    <>
      <DashboardHeader user={user} roleLabel="Advisor" />

      {/* A removed advisor keeps the account but loses advisor features (req 12). */}
      {mine.error && <Alert tone="warning">{mine.error}</Alert>}

      <div className="dash-stats">
        <Stat label="My students" value={mine.data?.total ?? '—'} icon="users" />
        <Stat label="Schedule not started" value={mine.data ? notStarted : '—'} icon="clock" hint="Among my students" />
        <Stat label="Pending requests" value={mine.data ? withRequests : '—'} icon="file" hint="Students waiting on me" />
        <Stat label="All advising students" value={all.data?.total ?? '—'} icon="grad" />
      </div>

      <div className="dash-row">
          <Card>
            <CardHeader title="My students · needs your action first" icon="users" />
            {/* The error (if any) is already shown once above the stats. */}
            <CardState loading={mine.loading}>
              {mine.error ? (
                <EmptyState icon="lock" title="Not available" description="Advisor features are only for advisors in the advising system." />
              ) : items.length === 0 ? (
                <EmptyState icon="users" title="No students assigned to you yet" description="The coordinator assigns advising students to advisors." />
              ) : (
                <div className="dash-list">
                  {items.map((s) => (
                    <Link key={s._id} to={`/advising-students/${s._id}`} className="ot-listitem">
                      <Avatar name={s.fullName} size={34} />
                      <span className="ot-listitem__body">
                        <span className="ot-listitem__title">{s.fullName}</span>
                        <span className="ot-listitem__sub">
                          {s.studentId} · {s.workflow.blockingStep ?? 'No blocking step'}
                        </span>
                      </span>
                      {s.workflow.status ? <StatusBadge status={s.workflow.status} /> : null}
                    </Link>
                  ))}
                </div>
              )}
            </CardState>
          </Card>
          <TermCard show={['advising']} />
      </div>

      {/* Req 121: the open schedules before the advising deadline and the automatic reminders */}
      {!mine.error && (
        <div className="dash-row dash-row--full">
          <DeadlineReminderCard />
        </div>
      )}
    </>
  );
}
