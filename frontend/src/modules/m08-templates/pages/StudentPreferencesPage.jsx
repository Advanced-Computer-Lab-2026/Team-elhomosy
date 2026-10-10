import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Alert, Card, CardHeader, PageHeader, Spinner, Tag } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { useAuth } from '../../../context/AuthContext';
import { fetchStudentPreferences } from '../api';
import PreferencesView from '../components/PreferencesView';

const formatDateTime = (d) =>
  new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/**
 * An advising student's scheduling preferences (Module 8, req 58, advisors + coordinator), read-only: the latest
 * submission in the student's priority order with its last update time. Opened from the student's advising details
 * (Module 5); the breadcrumb goes back there.
 */
export default function StudentPreferencesPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const isCoordinator = user?.role === 'coordinator';
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setData(null);
    setError('');
    fetchStudentPreferences(id)
      .then(setData)
      .catch((err) => setError(errorMessage(err)));
  }, [id]);

  const student = data?.student;
  // Coordinators reach students through the Students page, advisors through Advising students.
  const base = isCoordinator ? { label: 'Students', to: '/students' } : { label: 'Advising students', to: '/advising-students' };
  const crumbs = [
    base,
    { label: student?.fullName ?? 'Student', to: `${base.to}/${id}` },
    { label: 'Preferences' },
  ];

  return (
    <>
      <PageHeader
        title={student ? `${student.fullName}'s preferences` : 'Scheduling preferences'}
        subtitle={student ? `${student.studentId} · ${data.term.name}. Wishes only: academic and scheduling rules come first.` : undefined}
        breadcrumbs={crumbs}
      />

      {error && (
        <>
          <Alert tone="danger" title="Could not load the preferences">{error}</Alert>
        </>
      )}
      {!data && !error && <Spinner />}

      {data && (
        <Card>
          <CardHeader
            title="Ranked preferences"
            icon="sliders"
            action={
              data.preferences?.updatedAt && (
                <Tag>Updated {formatDateTime(data.preferences.updatedAt)}</Tag>
              )
            }
          />
          <PreferencesView preferences={data.preferences} />
        </Card>
      )}
    </>
  );
}
