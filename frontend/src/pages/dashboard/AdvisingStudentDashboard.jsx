import { Link } from 'react-router-dom';
import { Card, CardHeader, Stat, Button, StatusBadge, EmptyState, Avatar, KeyValue, Note, Tag } from '../../components/ui';
import api from '../../api/client';
import useLoad from './useLoad';
import { CardState, DashboardHeader, TermCard, formatDate } from './widgets';

const PROBATION_GPA = 3.7; // GUC scale: 0.7 best, 5.0 worst; 3.70 or above = probation

/** Advising student: standing, advisor, schedule status, preferences and current courses. */
export default function AdvisingStudentDashboard({ user }) {
  const profile = useLoad(() => api.get('/profile').then((r) => r.data.profile), []);
  const history = useLoad(() => api.get('/academic/me/history').then((r) => r.data), []);
  const prefs = useLoad(() => api.get('/templates/preferences/me').then((r) => r.data), []);

  const s = profile.data?.student;
  const gpa = history.data?.student?.gpa;
  const current = history.data?.current ?? [];
  const advisor = s?.assignedAdvisor;

  return (
    <>
      <DashboardHeader user={user} roleLabel="Advising student" />

      <div className="dash-stats">
        <Stat
          label="GPA"
          value={gpa != null ? gpa.toFixed(2) : '—'}
          icon="grad"
          hint={gpa != null ? (gpa >= PROBATION_GPA ? 'On probation (3.70 or above)' : 'Good standing') : undefined}
        />
        <Stat label="Completed hours" value={history.data?.student?.completedHours ?? '—'} icon="checkCircle" />
        <Stat label="Current semester" value={s?.currentSemester ?? '—'} icon="calendar" hint={s?.major === 'UNDECLARED' ? 'Undeclared' : s?.major} />
        <Stat label="Schedule status" value={s?.scheduleStatus ? <StatusBadge status={s.scheduleStatus} /> : '—'} icon="layers" />
      </div>

          <div className="dash-row dash-row--3">
            <Card>
              <CardHeader title="Your advisor" icon="user" />
              <CardState loading={profile.loading} error={profile.error}>
                {advisor ? (
                  <div className="ot-row">
                    <Avatar name={advisor.fullName} size={40} brand />
                    <div className="ot-col" style={{ gap: 2 }}>
                      <strong>{advisor.fullName}</strong>
                      <a href={`mailto:${advisor.email}`} className="dash-meta">
                        {advisor.email}
                      </a>
                    </div>
                  </div>
                ) : (
                  <EmptyState icon="user" title="Not assigned yet" description="The coordinator will assign you an advisor." />
                )}
              </CardState>
            </Card>

            <Card>
              <CardHeader
                title="Scheduling preferences"
                icon="sliders"
                action={
                  prefs.data?.open && (
                    <Button as={Link} to="/preferences" size="sm" variant={prefs.data.preferences ? 'secondary' : 'primary'}>
                      {prefs.data.preferences ? 'Update' : 'Submit'}
                    </Button>
                  )
                }
              />
              <CardState loading={prefs.loading} error={prefs.error}>
                <KeyValue
                  label="Status"
                  value={prefs.data?.preferences ? `Submitted · updated ${formatDate(prefs.data.preferences.updatedAt)}` : 'Not submitted yet'}
                />
                <Note>
                  {prefs.data?.open
                    ? 'Optional. Your advisor sees them while building your schedule.'
                    : 'The advising deadline has passed, so preferences can no longer be changed.'}
                </Note>
              </CardState>
            </Card>

            <TermCard show={['advising']} />
          </div>

          <div className="dash-row dash-row--full">
          <Card>
            <CardHeader title="Current courses" icon="book" />
            <CardState loading={history.loading} error={history.error}>
              {current.length === 0 ? (
                <EmptyState icon="book" title="No courses in progress" />
              ) : (
                <div className="dash-list">
                  {current.map((c) => (
                    <div key={c.courseCode} className="ot-listitem">
                      <Tag>{c.courseCode}</Tag>
                      <span className="ot-listitem__body">
                        <span className="ot-listitem__title">{c.courseName}</span>
                        <span className="ot-listitem__sub">{c.termLabel}</span>
                      </span>
                      <span className="dash-meta">{c.creditHours} CH</span>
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
