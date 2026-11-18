import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader, Button, Card, CardHeader, Badge, DataTable, EmptyState, Alert, Spinner } from '../../../components/ui';
import { useAuth } from '../../../context/AuthContext';
import { errorMessage } from '../../../api/client';
import { ASSIGNMENT_ACTION_LABELS, formatDate } from '../../m05-advisors/utils';
import AssignAdvisorModal from '../../m05-advisors/components/AssignAdvisorModal';
import { fetchEligibility } from '../../m10-academic/api';
import StudentScheduleCard from './StudentScheduleCard';
import StudentDetailsHeader from './StudentDetailsHeader';
import StudentFactsStrip from './StudentFactsStrip';
import StudentNextStep, { nextStepFor } from './StudentNextStep';
import StudentActivityHistory from '../../m01-auth/components/StudentActivityHistory';
import '../students.css';

const ACTION_TONES = { assigned: 'success', reassigned: 'info', unassigned: 'warning' };

/**
 * One student's details page, shared by:
 *   /students/:id              Module 4, req 9   (Coordinator, Administrator; every student)
 *   /advising-students/:id     Module 5, req 53  (Advisor; advising students only)
 * load(id) -> { student, advisorHistory }; list = { label, to } for the breadcrumb.
 * Every student gets the same layout, top to bottom: header (name, chips, ID · email, buttons), one facts strip,
 * a next-step card ONLY when something waits on the person viewing, the weekly schedule (req 31) and, for advising
 * students, the advisor history kept by req 14. Allowance and bachelor eligibility (req 59) come from Module 10.
 * Coordinators can assign / reassign an advising student's advisor here (req 14). Administrators only read.
 */
export default function StudentDetailsView({ id, load: loadStudent, list }) {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [assigning, setAssigning] = useState(false);
  const [eligibility, setEligibility] = useState(null);

  const load = useCallback(() => {
    setError('');
    return loadStudent(id)
      .then(setData)
      .catch((err) => setError(errorMessage(err)));
  }, [id, loadStudent]);

  useEffect(() => {
    setData(null);
    load();
  }, [load]);

  const student = data?.student;
  const studentKey = student?._id;
  const advisingId = student?.studentType === 'advising' ? studentKey : null;
  const academicStanding = student?.academicStanding;
  const semester = student?.currentSemester;

  // Req 59 (Module 10): credit-hour allowance + bachelor eligibility, advising students only. If it fails, those two
  // facts are simply left out of the strip.
  useEffect(() => {
    setEligibility(null);
    if (!advisingId) return undefined;
    let alive = true;
    fetchEligibility(advisingId)
      .then((e) => alive && setEligibility(e))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [advisingId, academicStanding, semester]);
  const crumbs = [list, { label: student?.fullName ?? 'Student' }];

  if (error) {
    return (
      <>
        <PageHeader title="Student" breadcrumbs={crumbs} />
        <Alert tone="danger">{error}</Alert>
      </>
    );
  }
  if (!student) return <Spinner />;

  const wf = student.workflow;
  const role = user?.role;
  const isAdvising = student.studentType === 'advising';
  const isCoordinator = role === 'coordinator';
  // Preferences (Module 8) and academic history (Module 10) pages exist for advisors and coordinators.
  const advisingLinks = isAdvising && (role === 'advisor' || isCoordinator);
  const historyLink = isCoordinator
    ? `/students/${student._id}/academic-history`
    : `/advising-students/${student._id}/academic-history?from=advising-students`;
  // Draft schedule (Module 6, reqs 62-72): the Coordinator for any advising student, an Advisor only for their own
  // (the draft API answers 403 to other advisors, so the button is hidden for them). Admins have no draft page.
  const draftLink = !isAdvising
    ? null
    : isCoordinator
      ? `/students/${student._id}/draft-schedule`
      : role === 'advisor' && student.advisor?._id === user?._id
        ? `/advising-students/${student._id}/draft-schedule`
        : null;

  const next = nextStepFor({
    student,
    role,
    userId: user?._id,
    draftLink,
    onAssignAdvisor: isCoordinator && isAdvising ? () => setAssigning(true) : null,
  });

  return (
    <div className="m04-details">
      <StudentDetailsHeader
        student={student}
        breadcrumbs={crumbs}
        actions={
          <>
            {isCoordinator && isAdvising && (
              <Button icon={student.advisor ? 'swap' : 'userPlus'} onClick={() => setAssigning(true)}>
                {student.advisor ? 'Reassign advisor' : 'Assign advisor'}
              </Button>
            )}
            {advisingLinks && (
              <Button icon="sliders" as={Link} to={`/advising-students/${student._id}/preferences`}>
                Preferences
              </Button>
            )}
            {draftLink && (
              <Button icon="calendar" as={Link} to={draftLink}>
                Draft schedule
              </Button>
            )}
            {advisingLinks && (
              <Button icon="grad" as={Link} to={historyLink}>
                Academic history
              </Button>
            )}
          </>
        }
      />

      <StudentFactsStrip student={student} eligibility={eligibility} showAdvisor={role !== 'advisor'} />

      <StudentNextStep next={next} workflow={wf} />

      <StudentScheduleCard student={student} />

      {isAdvising && (
        <Card>
          <CardHeader title="Advisor history" icon="clock" />
          <DataTable
            caption="Advisor history"
            rows={data.advisorHistory}
            columns={[
              { key: 'createdAt', header: 'Date', render: (h) => formatDate(h.createdAt) },
              { key: 'action', header: 'Action', render: (h) => <Badge tone={ACTION_TONES[h.action]}>{ASSIGNMENT_ACTION_LABELS[h.action] ?? h.action}</Badge> },
              { key: 'advisor', header: 'Advisor', render: (h) => h.advisor?.fullName ?? '—' },
              { key: 'previousAdvisor', header: 'Previous advisor', render: (h) => h.previousAdvisor?.fullName ?? '—' },
              { key: 'reason', header: 'Reason', render: (h) => h.reason ?? '—' },
              { key: 'performedBy', header: 'By', render: (h) => h.performedBy?.fullName ?? '—' },
            ]}
            empty={<EmptyState icon="clock" title="No advisor yet" description="Assignments and reassignments will appear here." />}
          />
        </Card>
      )}

      {/* Req 123: this student's processing and reopening history (Coordinator and Administrator only) */}
      {['coordinator', 'admin'].includes(role) && isAdvising && <StudentActivityHistory studentId={student._id} />}

      {isCoordinator && isAdvising && <AssignAdvisorModal student={student} open={assigning} onClose={() => setAssigning(false)} onDone={load} />}
    </div>
  );
}
