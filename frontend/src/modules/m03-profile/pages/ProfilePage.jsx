import { useAuth } from '../../../context/AuthContext';
import { Alert, Card, CardHeader, KeyValue, PageHeader, Stat } from '../../../components/ui';

export default function ProfilePage() {
  const { user } = useAuth();

  if (!user) {
    return (
      <>
        <PageHeader title="My profile" subtitle="Authentication required" req="4, 15" />
        <Alert tone="warning" title="Please sign in" style={{ marginTop: 20 }}>
          Your account details will appear here once you are logged in.
        </Alert>
      </>
    );
  }

  const roleLabel = user.role === 'student'
    ? (user.student?.studentType === 'advising' ? 'Advising Student' : 'Normal Student')
    : user.role.charAt(0).toUpperCase() + user.role.slice(1);

  return (
    <>
      <PageHeader title="My profile" subtitle={roleLabel} req="4, 15" />

      <div className="ot-grid ot-grid--3" style={{ marginTop: 20 }}>
        <Stat label="Full name" value={user.fullName} />
        <Stat label="Email" value={user.email} />
        <Stat label="Account status" value={user.isActive ? 'Active' : 'Inactive'} />
      </div>

      <Card style={{ marginTop: 20 }}>
        <CardHeader title="Personal information" icon="user" />
        <div className="ot-grid ot-grid--2" style={{ marginTop: 16 }}>
          <KeyValue label="Role" value={roleLabel} />
          <KeyValue label="Access" value={user.isActive ? 'Allowed' : 'Blocked'} />
          <KeyValue label="Student ID" value={user.student?.studentId ?? '—'} />
          <KeyValue label="Faculty" value={user.student?.faculty ?? '—'} />
          <KeyValue label="Major" value={user.student?.major ?? '—'} />
          <KeyValue label="Current semester" value={user.student?.currentSemester ? `${user.student.currentSemester}` : '—'} />
        </div>
      </Card>

      {user.student && (
        <Card style={{ marginTop: 20 }}>
          <CardHeader title="Academic summary" icon="grad" />
          <div className="ot-grid ot-grid--2" style={{ marginTop: 16 }}>
            <KeyValue label="Student type" value={user.student.studentType} />
            <KeyValue label="GPA" value={user.student.gpa ?? '—'} />
            <KeyValue label="Academic standing" value={user.student.academicStanding ?? '—'} />
            <KeyValue label="Wallet balance" value={user.student.walletBalance ?? 0} />
            <KeyValue label="Enrollment status" value={user.student.enrollmentStatus ?? '—'} />
            <KeyValue label="Study group" value={user.student.studyGroup ?? '—'} />
          </div>
        </Card>
      )}
    </>
  );
}
