import { useAuth } from '../context/AuthContext';
import { PageHeader, Card, CardHeader, Stat, KeyValue, Alert } from '../components/ui';

const roleLabels = {
  admin: 'Administrator',
  coordinator: 'Coordinator',
  advisor: 'Advisor',
  student: 'Student',
};

export default function Home() {
  const { user } = useAuth();

  const roleLabel = user ? roleLabels[user.role] ?? 'User' : 'Signed-in user';
  const studentTypeLabel = user?.role === 'student' ? (user.student?.studentType === 'advising' ? 'Advising student' : 'Normal student') : null;

  const stats = [
    { label: 'Role', value: studentTypeLabel ?? roleLabel },
    { label: 'Email', value: user?.email ?? '—' },
    { label: 'Status', value: user?.isActive ? 'Active' : 'Inactive' },
  ];

  return (
    <>
      <PageHeader
        title={user ? `Welcome, ${user.fullName}` : 'Welcome'}
        subtitle={user ? `${roleLabel}${studentTypeLabel ? ` • ${studentTypeLabel}` : ''}` : 'Please sign in to continue.'}
      />

      <div className="ot-grid ot-grid--3" style={{ marginTop: 20 }}>
        {stats.map((item) => (
          <Stat key={item.label} label={item.label} value={item.value} />
        ))}
      </div>

      <Card style={{ marginTop: 20 }}>
        <CardHeader title="Workspace overview" icon="home" />
        <div className="ot-grid ot-grid--2" style={{ marginTop: 16 }}>
          <KeyValue label="Access" value={user ? 'Signed in and connected' : 'Not signed in'} />
          <KeyValue label="Next step" value="Use the left sidebar to continue into your module" />
          <KeyValue label="Environment" value="Shared Atlas + Express + Vite" />
          <KeyValue label="System" value="University Schedule Management System" />
        </div>
      </Card>

      {!user && (
        <Alert tone="warning" title="Authentication required" style={{ marginTop: 20 }}>
          Please log in to access your scheduled pages and tools.
        </Alert>
      )}
    </>
  );
}
