import { Card, CardHeader, KeyValue } from '../../../components/ui';

/** MODULE 10, req 54: advisor, major, GPA, completed hours and current semester (the stored values). */
export default function SummaryCard({ student }) {
  return (
    <Card>
      <CardHeader title="Student summary" icon="grad" req="54" />
      <div className="ot-grid ot-grid--4">
        <KeyValue label="Advisor" icon="user" value={student.advisor?.fullName ?? 'Not assigned'} />
        <KeyValue label="Major" value={student.major} />
        <KeyValue label="GPA" value={student.gpa != null ? student.gpa.toFixed(2) : null} />
        <KeyValue label="Completed hours" value={student.completedHours} />
        <KeyValue label="Current semester" value={student.currentSemester} />
        <KeyValue label="Student ID" value={<span className="ot-mono">{student.studentId}</span>} />
      </div>
    </Card>
  );
}
