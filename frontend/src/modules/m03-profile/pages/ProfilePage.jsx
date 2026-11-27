import { useEffect, useState } from 'react';
import api, { errorMessage } from '../../../api/client';
import { PageHeader, Avatar, Button, Alert, Spinner } from '../../../components/ui';
import { ROLE_LABELS } from '../labels';
import '../house.css';
import '../profile.css';

// a normal student is just "Student" on their profile; an advising student stays "Advising student"
const STUDENT_TYPE_LABELS = { normal: 'Normal student', advising: 'Advising student' };
const STANDING_LABELS = { good: 'Good standing', probation: 'Probation' };

/**
 * The student facts of req 4 (and req 15) in titled groups, two facts per line, each group an even number so every
 * line is full. Each fact is shown once (the role is in the grey line under the name).
 *  - Studies: student type, student ID, major, current semester.
 *  - Advising: academic standing, schedule status, advisor, advisor's email (req 15).
 *    Normal students: Status, with academic standing and schedule status.
 */
function groupsOf(s) {
  const studies = [
    ['Student type', STUDENT_TYPE_LABELS[s.studentType]],
    ['Student ID', <span key="id" className="ot-mono">{s.studentId}</span>],
    ['Major', s.major],
    ['Current semester', s.currentSemester],
  ];
  // Every value in the same dark text: coloured text looked like a link, and one colour per row felt random.
  const status = [
    ['Academic standing', STANDING_LABELS[s.academicStanding] ?? s.academicStanding],
    ['Schedule status', s.scheduleStatus || 'No schedule yet'],
  ];
  const isAdvising = s.studentType === 'advising';
  if (isAdvising) {
    const a = s.assignedAdvisor;
    status.push(['Advisor', a ? a.fullName : 'Not assigned yet'], ["Advisor's email", a ? a.email : '—']);
  }
  return [
    { title: 'Studies', facts: studies },
    { title: isAdvising ? 'Advising' : 'Status', facts: status },
  ];
}

/**
 * Req 4: my profile, with what applies to my role; req 15: my assigned advisor (advising students).
 * House style, like My extra hours and Graduation plan: one sheet with a teal banner and your initials circle on top,
 * then your name and "role · GUC email", then for students short titled groups of hairline rows (as "Your record" on
 * Academic history), all values in plain text.
 * Staff see only the name and that line, which is all req 4 asks for them. The page opens from your name at the
 * bottom of the sidebar.
 */
export default function ProfilePage() {
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    setError('');
    api
      .get('/profile')
      .then(({ data }) => setProfile(data.profile))
      .catch((err) => setError(errorMessage(err)));
  }, [reloadKey]);

  return (
    <>
      <PageHeader title="My Profile" />
      {/* loading / could not load: the same full-height sheet, its content centred (never a shorter page) */}
      {!profile && (
        <div className="m03-x m03-pf-wait">
          {error ? (
            <Alert tone="danger" title="Couldn't load your profile">
              {error}{' '}
              <Button size="sm" variant="ghost" onClick={() => setReloadKey((k) => k + 1)}>
                Try again
              </Button>
            </Alert>
          ) : (
            <Spinner label="Loading your profile…" />
          )}
        </div>
      )}
      {profile && (
        <div className="m03-x m03-pf">
          <div className="m03-pf-cover" aria-hidden="true" />
          <section className="m03-pf-sec">
            <span className="m03-pf-avatar">
              <Avatar name={profile.fullName} size={88} brand />
            </span>
            <div className="m03-pf-sec__head">
              <h2>{profile.fullName}</h2>
              {/* Req 4: the role, once, as plain text */}
              <p>
                {ROLE_LABELS[profile.role] ?? profile.role} · {profile.email}
              </p>
            </div>
            {profile.student && groupsOf(profile.student).map((group) => (
              <div key={group.title} className="m03-pf-group">
                <h3>{group.title}</h3>
                <dl className="m03-pf-list">
                  {group.facts.map(([label, value]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{value ?? '—'}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </section>
        </div>
      )}
    </>
  );
}
