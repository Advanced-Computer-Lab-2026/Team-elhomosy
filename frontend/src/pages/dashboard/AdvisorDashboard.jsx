import { Link } from 'react-router-dom';
import { Stat, StatusBadge, EmptyState, Avatar, Alert, Section } from '../../components/ui';
import api from '../../api/client';
import useLoad from './useLoad';
import { CardState, DashboardHeader, TermCard } from './widgets';

/** Advisor: my assigned students and where each one is in the workflow. */
export default function AdvisorDashboard({ user }) {
  const mine = useLoad(() => api.get('/advisors/students', { params: { advisor: 'me', limit: 100 } }).then((r) => r.data), []);

  const items = mine.data?.items ?? [];
  const notStarted = items.filter((s) => !s.workflow.status || s.workflow.status === 'Not Started').length;
  const withRequests = items.filter((s) => s.workflow.pendingRequestTypes?.length).length;

  return (
    <>
      <DashboardHeader user={user} roleLabel="Advisor" />

      {/* A removed advisor keeps the account but loses advisor features (req 12). */}
      {mine.error && <Alert tone="warning">{mine.error}</Alert>}

      <div className="dash-stats dash-stats--3">
        <Stat label="My students" value={mine.data?.total ?? '—'} icon="users" />
        <Stat label="Schedule not started" value={mine.data ? notStarted : '—'} icon="clock" hint="Among my students" />
        <Stat label="Pending requests" value={mine.data ? withRequests : '—'} icon="file" hint="Students waiting on me" />
      </div>

      <div className="dash-row">
          <Section title="My students">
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
          </Section>
          <TermCard show={['advising']} />
      </div>
    </>
  );
}
