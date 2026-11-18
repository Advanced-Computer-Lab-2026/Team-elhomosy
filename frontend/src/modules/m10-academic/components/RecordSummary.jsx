import { Avatar, Badge } from '../../../components/ui';
import GpaChart from './GpaChart';
import { REGULAR_SECTION_KEYS } from '../useStudentRecord';
import { PROBATION_GPA, STANDING_LABELS, formatGpa } from '../recordLabels';

/** "Winter 2024/2025" -> "Win 24/25" */
const shortLabel = (label) => {
  const year = /(\d{4})\/(\d{4})/.exec(label);
  return year ? `${label.slice(0, 3)} ${year[1].slice(2)}/${year[2].slice(2)}` : label.slice(0, 8);
};

/**
 * MODULE 10 (req 54): the hero card of the advising student's Academic history page.
 * Left: cumulative GPA, academic standing, the scale note, completed hours · semester · major, and the advisor.
 * Right: the GPA-per-term chart (regular terms, oldest first, plus the in-progress term).
 *   student   history.student (the stored GPA, completed hours, current semester, major, advisor)
 *   standing  the logged-in user's student.academicStanding ('good' | 'probation')
 *   sections  useStudentRecord's sections (newest first) · current: useStudentRecord's in-progress term or null
 */
export default function RecordSummary({ student, standing, sections, current }) {
  const points = sections
    .filter((s) => REGULAR_SECTION_KEYS.includes(s.key) && s.gpa != null)
    .slice()
    .reverse()
    .map((s) => ({ label: s.label, gpa: s.gpa, short: shortLabel(s.label) }));
  const advisor = student.advisor?.fullName;
  const major = student.major === 'UNDECLARED' ? 'Undeclared' : student.major ?? '—';

  return (
    <section className="m10-hist-hero" aria-label="Your record">
      <div className="m10-hist-hero__facts">
        <span className="m10-hist-eyebrow">Cumulative GPA</span>
        <div className="m10-hist-gpa">
          <span className="m10-hist-gpa__value">{formatGpa(student.gpa)}</span>
          {standing && (
            <Badge tone={standing === 'probation' ? 'warning' : 'success'}>{STANDING_LABELS[standing] ?? standing}</Badge>
          )}
        </div>
        <p className="m10-hist-note">GUC scale: 0.7 is best, probation from {PROBATION_GPA.toFixed(2)}.</p>

        <div className="m10-hist-strip">
          <div>
            <span className="m10-hist-strip__value">{student.completedHours ?? '—'}</span>
            <span className="m10-hist-strip__label">Completed hours</span>
          </div>
          <div>
            <span className="m10-hist-strip__value">{student.currentSemester ?? '—'}</span>
            <span className="m10-hist-strip__label">Semester</span>
          </div>
          <div>
            <span className="m10-hist-strip__value">{major}</span>
            <span className="m10-hist-strip__label">Major</span>
          </div>
        </div>

        <div className="m10-hist-advisor">
          {advisor ? <Avatar name={advisor} size={36} /> : <span className="m10-hist-advisor__none" aria-hidden="true" />}
          <span>
            <span className="m10-hist-advisor__name">{advisor ?? 'Not assigned yet'}</span>
            <span className="m10-hist-advisor__role">Your advisor</span>
          </span>
        </div>
      </div>

      <div className="m10-hist-hero__chart">
        <div className="m10-hist-hero__charthead">
          <span className="m10-hist-eyebrow">GPA per term</span>
        </div>
        <GpaChart points={points} current={current ? { label: current.label, short: shortLabel(current.label) } : null} />
      </div>
    </section>
  );
}
