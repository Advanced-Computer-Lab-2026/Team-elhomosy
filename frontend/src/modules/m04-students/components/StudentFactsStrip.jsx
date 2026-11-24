import { Card } from '../../../components/ui';
import { majorLabel } from '../../m05-advisors/utils';
import { PROBATION_GPA } from '../../m10-academic/recordLabels';

/** One fact: small grey label, bold value, optional small grey note. */
function Fact({ label, value, note, tone }) {
  return (
    <div className="m04-fact">
      <span className="m04-fact__label">{label}</span>
      <span className={tone ? `m04-fact__value m04-fact__value--${tone}` : 'm04-fact__value'}>{value ?? '—'}</span>
      {note && (
        <span className="m04-fact__note" title={typeof note === 'string' ? note : undefined}>
          {note}
        </span>
      )}
    </div>
  );
}

/** "Eligible" / "Not yet" and a short reason, from Module 10's GET /academic/:id/eligibility (req 59). */
function bachelorFact(eligibility) {
  if (eligibility?.bachelorEligible == null) return null;
  if (eligibility.bachelorEligible) {
    // "Eligible (1 failed semester 1-6 course)" -> note "1 failed semester 1-6 course"
    const extra = /^Eligible \((.+)\)$/.exec(eligibility.bachelorEligibility ?? '')?.[1];
    return { value: 'Eligible', note: extra };
  }
  return { value: 'Not yet', note: eligibility.bachelorReasons?.[0] };
}

/**
 * The student's facts in one card, one row (wraps on small screens). Shared by the coordinator's (Module 4) and the
 * advisor's (Module 5) student details page.
 *   student      the student from the details API
 *   eligibility  Module 10's eligibility for advising students (allowance + bachelor, req 59), or null while loading
 *                or when it isn't available: those two facts are then left out
 *   showAdvisor  the advisor's name (coordinator view only; an advisor never sees "Advisor: You")
 */
export default function StudentFactsStrip({ student, eligibility, showAdvisor, advisorSince = null }) {
  const isAdvising = student.studentType === 'advising';
  const onProbation = student.academicStanding === 'probation';
  const program = [student.faculty, majorLabel(student.major)].filter(Boolean).join(' · ');
  const bachelor = isAdvising ? bachelorFact(eligibility) : null;

  return (
    <Card className="m04-facts" aria-label="Student facts">
      <Fact label="Program" value={program || null} />
      <Fact label="Semester" value={student.currentSemester} />
      <Fact label="Group" value={student.studyGroup} />
      <Fact
        label="GPA"
        value={student.gpa != null ? Number(student.gpa).toFixed(2) : null}
        tone={onProbation ? 'danger' : undefined}
        note={onProbation ? `limit ${PROBATION_GPA.toFixed(2)}` : undefined}
      />
      <Fact label="Completed" value={student.completedHours != null ? `${student.completedHours} h` : null} />
      {isAdvising && eligibility?.creditAllowance != null && (
        <Fact
          label="Allowance"
          value={`${eligibility.creditAllowance} h`}
          note={eligibility.onProbation && eligibility.standardAllowance != null ? `${eligibility.standardAllowance} − 25% probation` : undefined}
        />
      )}
      {bachelor && <Fact label="Bachelor" value={bachelor.value} note={bachelor.note} />}
      {showAdvisor && isAdvising && (
        <Fact
          label="Advisor"
          value={student.advisor?.fullName ?? 'Unassigned'}
          tone={student.advisor ? undefined : 'muted'}
          note={advisorSince ? `since ${advisorSince}` : undefined}
        />
      )}
    </Card>
  );
}
