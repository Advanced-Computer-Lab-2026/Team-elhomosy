import { Link, useParams } from 'react-router-dom';
import { Alert, Card, CardHeader, KeyValue, PageHeader, Stat } from '../../../components/ui';

const MOCK_STUDENTS = [
  { _id: 's1', fullName: 'Nour Adel', email: 'nour.adel@student.guc.edu.eg', studentId: '64-10101', studentType: 'advising', major: 'CS', faculty: 'MET', status: 'Active', gpa: 1.4, currentSemester: 6, enrollmentStatus: 'active', studyGroup: 'CS-6A' },
  { _id: 's2', fullName: 'Youssef Ibrahim', email: 'youssef.ibrahim@student.guc.edu.eg', studentId: '64-10102', studentType: 'normal', major: 'AI', faculty: 'MET', status: 'Active', gpa: 2.2, currentSemester: 5, enrollmentStatus: 'active', studyGroup: 'AI-5C' },
  { _id: 's3', fullName: 'Omar Khalil', email: 'omar.khalil@student.guc.edu.eg', studentId: '64-10103', studentType: 'normal', major: 'CS', faculty: 'MET', status: 'Pending review', gpa: 3.1, currentSemester: 4, enrollmentStatus: 'active', studyGroup: 'CS-4B' },
  { _id: 's4', fullName: 'Salma Hassan', email: 'salma.hassan@student.guc.edu.eg', studentId: '64-10104', studentType: 'advising', major: 'DMET', faculty: 'MET', status: 'Active', gpa: 1.7, currentSemester: 7, enrollmentStatus: 'active', studyGroup: 'DMET-7A' },
];

export default function StudentDetailsPage() {
  const { id } = useParams();
  const student = MOCK_STUDENTS.find((item) => item._id === id);

  if (!student) {
    return (
      <>
        <PageHeader title="Student details" subtitle="Record not found" breadcrumbs={[{ label: 'Students', to: '/students' }]} />
        <Alert tone="warning" title="Student not found" style={{ marginTop: 20 }}>
          Return to the <Link to="/students">directory</Link> to select a valid student.
        </Alert>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={student.fullName}
        subtitle={`${student.studentType} student • ${student.major}`}
        breadcrumbs={[{ label: 'Students', to: '/students' }, { label: student.fullName }]}
        req="9"
      />

      <div className="ot-grid ot-grid--3" style={{ marginTop: 20 }}>
        <Stat label="Student ID" value={student.studentId} />
        <Stat label="Faculty" value={student.faculty} />
        <Stat label="Current GPA" value={String(student.gpa)} />
      </div>

      <Card style={{ marginTop: 20 }}>
        <CardHeader title="Profile overview" icon="user" />
        <div className="ot-grid ot-grid--2" style={{ marginTop: 16 }}>
          <KeyValue label="Email" value={student.email} />
          <KeyValue label="Enrollment status" value={student.enrollmentStatus} />
          <KeyValue label="Student type" value={student.studentType} />
          <KeyValue label="Study group" value={student.studyGroup} />
          <KeyValue label="Current semester" value={student.currentSemester} />
          <KeyValue label="Advising status" value={student.status} />
        </div>
      </Card>
    </>
  );
}
