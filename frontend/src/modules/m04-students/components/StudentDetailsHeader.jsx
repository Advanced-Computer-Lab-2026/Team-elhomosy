import { PageHeader } from '../../../components/ui';
import { studentTypeLabel } from '../utils';

/**
 * Top of the student details page (Module 4 /students/:id and Module 5 /advising-students/:id): breadcrumbs, the name
 * with its chips, "ID · email" under it, and the page's buttons (passed in by the page, handlers unchanged).
 * Chips: the student type (always), "On probation" (academicStanding === 'probation'), and "Account inactive" /
 * "Not enrolled" only when that is the case (nothing for the normal case).
 */
export default function StudentDetailsHeader({ student, breadcrumbs, actions }) {
  const onProbation = student.academicStanding === 'probation';
  return (
    <PageHeader
      className="m04-dhead"
      breadcrumbs={breadcrumbs}
      title={student.fullName}
      titleAside={
        <span className="m04-dhead__chips">
          <span className="m04-chip m04-chip--teal">{studentTypeLabel(student.studentType)} student</span>
          {onProbation && <span className="m04-chip m04-chip--red">On probation</span>}
          {student.isActive === false && <span className="m04-chip m04-chip--red">Account inactive</span>}
          {student.enrollmentStatus === 'inactive' && <span className="m04-chip m04-chip--red">Not enrolled</span>}
        </span>
      }
      subtitle={
        <span className="m04-dhead__sub">
          <span className="ot-mono">{student.studentId}</span>
          <span aria-hidden="true"> · </span>
          <span className="m04-dhead__email">{student.email}</span>
        </span>
      }
      actions={actions}
    />
  );
}
