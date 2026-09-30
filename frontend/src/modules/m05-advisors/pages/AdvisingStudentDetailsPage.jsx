import { Link, useParams } from 'react-router-dom';
import { Alert, Card, CardHeader, KeyValue, PageHeader, Stat } from '../../../components/ui';

const MOCK_STUDENTS = [
  { _id: 's1', fullName: 'Nour Adel', email: 'nour.adel@student.guc.edu.eg', studentId: '64-10101', major: 'CS', status: 'Draft ready', semester: 6, advisingReason: 'Course planning', gpa: 1.4 },
  { _id: 's2', fullName: 'Salma Hassan', email: 'salma.hassan@student.guc.edu.eg', studentId: '64-10104', major: 'DMET', status: 'Ready for student review', semester: 7, advisingReason: 'Semester registration', gpa: 1.7 },
  { _id: 's3', fullName: 'Abdallah Nasser', email: 'abdallah.nasser@student.guc.edu.eg', studentId: '64-10105', major: 'AI', status: 'Processed', semester: 5, advisingReason: 'Schedule refresh', gpa: 2.1 },
  { _id: 's4', fullName: 'Maya Farouk', email: 'maya.farouk@student.guc.edu.eg', studentId: '64-10106', major: 'CS', status: 'Draft ready', semester: 4, advisingReason: 'Subject load', gpa: 2.4 },
];

export default function AdvisingStudentDetailsPage() {
  const { id } = useParams();
  const student = MOCK_STUDENTS.find((item) => item._id === id);

  if (!student) {
    return (
      <>
        <PageHeader title="Advising student details" subtitle="Record not found" breadcrumbs={[{ label: 'Advising students', to: '/advising-students' }]} />
        <Alert tone="warning" title="Student not found" style={{ marginTop: 20 }}>
          Return to the <Link to="/advising-students">advising students list</Link>.
        </Alert>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={student.fullName}
        subtitle={`${student.major} • Semester ${student.semester}`}
        breadcrumbs={[{ label: 'Advising students', to: '/advising-students' }, { label: student.fullName }]}
        req="53"
      />

      <div className="ot-grid ot-grid--3" style={{ marginTop: 20 }}>
        <Stat label="Student ID" value={student.studentId} />
        <Stat label="Current GPA" value={String(student.gpa)} />
        <Stat label="Workflow" value={student.status} />
      </div>

      <Card style={{ marginTop: 20 }}>
        <CardHeader title="Student overview" icon="user" />
        <div className="ot-grid ot-grid--2" style={{ marginTop: 16 }}>
          <KeyValue label="Email" value={student.email} />
          <KeyValue label="Major" value={student.major} />
          <KeyValue label="Semester" value={student.semester} />
          <KeyValue label="Advising reason" value={student.advisingReason} />
          <KeyValue label="Workflow status" value={student.status} />
          <KeyValue label="Assigned advisor" value="Ahmed Mansour" />
        </div>
      </Card>
    </>
  );
}
