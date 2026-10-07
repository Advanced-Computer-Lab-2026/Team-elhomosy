import { useEffect, useState } from 'react';
import api, { errorMessage } from '../../../api/client';
import { PageHeader, Card, CardHeader, KeyValue, StatusBadge, Alert, Spinner } from '../../../components/ui';
import AssignedAdvisorCard from '../components/AssignedAdvisorCard';

const ROLE_LABELS = { student: 'Student', advisor: 'Advisor', coordinator: 'Coordinator', admin: 'Administrator' };
const STUDENT_TYPE_LABELS = { normal: 'Normal student', advising: 'Advising student' };
const STANDING_LABELS = { good: 'Good standing', probation: 'Probation' };

/** Req 4: my profile, with the fields that apply to my role. Advising students also get req 15's card. */
export default function ProfilePage() {
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/profile')
      .then(({ data }) => setProfile(data.profile))
      .catch((err) => setError(errorMessage(err)));
  }, []);

  const student = profile?.student;
  const isAdvising = student?.studentType === 'advising';

  return (
    <>
      <PageHeader title="My profile" />
      {error && <Alert tone="danger">{error}</Alert>}
      {!profile && !error && <Spinner label="Loading your profile…" />}
      {profile && (
        <div className="ot-col">
          <Card>
            <CardHeader title="Account" icon="user" req="4" />
            <div className="ot-grid ot-grid--2">
              <KeyValue label="Full name" value={profile.fullName} icon="user" />
              <KeyValue label="GUC email" value={profile.email} icon="mail" />
              <KeyValue label="Role" value={ROLE_LABELS[profile.role]} icon="shield" />
            </div>
          </Card>

          {student && (
            <Card>
              <CardHeader title="Student details" icon="grad" req="4" />
              <div className="ot-grid ot-grid--4">
                <KeyValue label="Student ID" value={student.studentId} />
                <KeyValue label="Student type" value={STUDENT_TYPE_LABELS[student.studentType]} />
                <KeyValue label="Major" value={student.major} />
                <KeyValue label="Current semester" value={student.currentSemester} />
                <KeyValue label="Academic standing" value={STANDING_LABELS[student.academicStanding]} />
                {isAdvising && (
                  <KeyValue label="Assigned advisor" value={student.assignedAdvisor?.fullName ?? 'Not assigned yet'} />
                )}
                <KeyValue
                  label="Schedule status"
                  value={student.scheduleStatus ? <StatusBadge status={student.scheduleStatus} /> : 'Not assigned yet'}
                />
              </div>
            </Card>
          )}

          {isAdvising && <AssignedAdvisorCard />}
        </div>
      )}
    </>
  );
}
