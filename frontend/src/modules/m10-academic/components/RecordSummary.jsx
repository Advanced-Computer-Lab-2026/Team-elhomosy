import { Badge, Card, CardHeader, KeyValue } from '../../../components/ui';
import GpaChart from './GpaChart';
import { REGULAR_SECTION_KEYS } from '../useStudentRecord';
import { STANDING_LABELS, formatGpa } from '../recordLabels';

/**
 * MODULE 10 (req 54): the summary strip of the advising student's Academic history page, with the GPA-per-term chart.
 *   student   history.student (GPA, completed hours, current semester, advisor: the stored values)
 *   standing  the logged-in user's student.academicStanding ('good' | 'probation')
 *   sections  useStudentRecord's sections (newest first)
 */
export default function RecordSummary({ student, standing, sections }) {
  // Chart: regular Winter / Spring / Summer sections only, oldest first. "Winter 2024/2025" -> "Win 24/25"
  const points = sections
    .filter((s) => REGULAR_SECTION_KEYS.includes(s.key) && s.gpa != null)
    .slice()
    .reverse()
    .map((s) => ({ label: s.label, gpa: s.gpa, short: `${s.label.slice(0, 3)} ${s.academicYear.slice(2, 4)}/${s.academicYear.slice(7, 9)}` }));

  return (
    <div className="m10-rec-top">
      <Card>
        <CardHeader title="Summary" icon="grad" />
        <div className="ot-grid ot-grid--3">
          <KeyValue label="GPA" value={formatGpa(student.gpa)} />
          <KeyValue label="Completed hours" value={student.completedHours} />
          <KeyValue label="Current semester" value={student.currentSemester} />
          <KeyValue
            label="Academic standing"
            value={
              standing ? (
                <Badge tone={standing === 'probation' ? 'warning' : 'success'} dot={false}>
                  {STANDING_LABELS[standing] ?? standing}
                </Badge>
              ) : (
                '—'
              )
            }
          />
          <KeyValue label="Advisor" icon="user" value={student.advisor?.fullName ?? 'Not assigned'} />
        </div>
      </Card>
      <Card>
        <CardHeader title="GPA per term" icon="layers" />
        <GpaChart points={points} />
      </Card>
    </div>
  );
}
