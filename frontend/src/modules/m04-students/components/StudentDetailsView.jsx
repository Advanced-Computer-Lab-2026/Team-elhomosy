import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader, BackLink, Icon, Button, Card, CardHeader, Badge, DataTable, EmptyState, Alert, Spinner, Modal } from '../../../components/ui';
import { useAuth } from '../../../context/AuthContext';
import { errorMessage } from '../../../api/client';
import { ASSIGNMENT_ACTION_LABELS, formatDate } from '../../m05-advisors/utils';
import AssignAdvisorModal from '../../m05-advisors/components/AssignAdvisorModal';
import AdvisorHistoryTimeline from '../../m05-advisors/components/AdvisorHistoryTimeline';
import { fetchEligibility } from '../../m10-academic/api';
import StudentScheduleCard from './StudentScheduleCard';
import StudentDetailsHeader from './StudentDetailsHeader';
import StudentFactsStrip from './StudentFactsStrip';
import StudentProfileCard from './StudentProfileCard';
import StudentNextStep, { nextStepFor } from './StudentNextStep';
import StudentActivityHistory from '../../m01-auth/components/StudentActivityHistory';
import '../students.css';

const ACTION_TONES = { assigned: 'success', reassigned: 'info', unassigned: 'warning' };

/** "Semester 1-6 courses not completed: MATH 301, PHYSp 301, …" -> "semester 1-6 courses not completed (32 left)" */
function shortReason(reason) {
  if (!reason) return null;
  const [head, list] = reason.split(/:\s*/, 2);
  if (!list) return reason;
  const left = list.split(',').filter((x) => x.trim()).length;
  return `${head.charAt(0).toLowerCase()}${head.slice(1)} (${left} left)`;
}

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
  const [scheduleHistory, setScheduleHistory] = useState(false); // the Processing history pop-up (Coordinator, Administrator)
  const [advisorHistoryOpen, setAdvisorHistoryOpen] = useState(false); // the Administrator's read-only Advisor history pop-up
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
  const back = <BackLink to={list.to} label={list.label} />; // level 1: back to the list, with its filters

  if (error) {
    return (
      <div className="m04-details">
        {back}
        <PageHeader title="Student" />
        <Alert tone="danger">{error}</Alert>
      </div>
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

  // Coordinator or advisor + advising student: the profile layout (the history tables move into pop-ups)
  const coordinatorView = isCoordinator && isAdvising;
  const advisorView = role === 'advisor' && isAdvising;
  const adminView = role === 'admin' && isAdvising;
  const seesHistory = coordinatorView || adminView; // reqs 14, 123: advisor + processing history
  const isMine = student.advisor?._id === user?._id;
  const lastAssigned = (data.advisorHistory ?? []).find((h) => h.action !== 'unassigned' && h.advisor?._id === student.advisor?._id);
  const advisorSince = student.advisor && lastAssigned ? formatDate(lastAssigned.createdAt) : null;

  // Normal students: one profile card on top (name, ID, email, program, semester, group, GPA, hours) and a compact
  // schedule. They have no advisor, draft, preferences or history buttons, so nothing else is needed.
  if (!isAdvising) {
    return (
      <div className="m04-details">
        <StudentProfileCard student={student} back={back} />
        <StudentNextStep next={next} workflow={wf} />
        <StudentScheduleCard student={student} compact />
      </div>
    );
  }

  // Coordinator or advisor + advising student: the profile card (actions on top: Academic history, Preferences), a facts
  // line (Advisor since … | Bachelor), then the schedule with the allowance meter and "Review draft schedule".
  //  - Coordinator: "Reassign" next to the advisor (its pop-up shows the advisor history) and "Processing history".
  //  - Administrator: read-only. "Advisor history" (a pop-up) instead of Reassign, and "Processing history"; no Academic
  //    history, Preferences or draft buttons (those pages are the Coordinator's and advisors').
  //  - Advisor: no history at all (reqs 14 and 123 give the advisor and processing histories to the Coordinator and
  //    Administrator only); the draft button shows for their own students only.
  if (coordinatorView || advisorView || adminView) {
    const bachelor =
      eligibility?.bachelorEligible == null
        ? null
        : eligibility.bachelorEligible
          ? { value: 'Eligible', note: /^Eligible \((.+)\)$/.exec(eligibility.bachelorEligibility ?? '')?.[1] }
          : { value: 'Not yet', note: shortReason(eligibility.bachelorReasons?.[0]) };
    return (
      <div className="m04-details">
        <StudentProfileCard
          student={student}
          back={back}
          actions={
            adminView ? null : (
            <>
              <Button size="sm" icon="grad" as={Link} to={historyLink}>
                Academic history
              </Button>
              <Button size="sm" icon="sliders" as={Link} to={`/advising-students/${student._id}/preferences`}>
                Preferences
              </Button>
            </>
            )
          }
        >
          <span className="m04-more">
            Advisor{' '}
            {student.advisor ? (
              <>
                <b>
                  {student.advisor.fullName}
                  {advisorView && isMine ? ' (you)' : ''}
                </b>
                {advisorSince && <span>since {advisorSince}</span>}
              </>
            ) : (
              <b>Unassigned</b>
            )}
            {coordinatorView && (
              <button type="button" className="m04-more__link" onClick={() => setAssigning(true)}>
                <Icon name={student.advisor ? 'swap' : 'userPlus'} size={13} />
                {student.advisor ? 'Reassign' : 'Assign an advisor'}
              </button>
            )}
            {adminView && data.advisorHistory?.length > 0 && (
              <button type="button" className="m04-more__link" onClick={() => setAdvisorHistoryOpen(true)}>
                <Icon name="clock" size={13} />
                Advisor history
              </button>
            )}
          </span>
          {bachelor && (
            <span className="m04-more m04-more--fill">
              Bachelor project <b>{bachelor.value}</b>
              {bachelor.note && (
                <span className="m04-more__note" title={bachelor.note}>
                  · {bachelor.note}
                </span>
              )}
            </span>
          )}
        </StudentProfileCard>

        <StudentNextStep next={next} workflow={wf} />

        <StudentScheduleCard
          student={student}
          compact
          allowance={eligibility}
          action={
            <>
              {seesHistory && (
                <Button size="sm" icon="clock" onClick={() => setScheduleHistory(true)} title="Every time this schedule was processed or reopened">
                  Processing history
                </Button>
              )}
              {draftLink && (
                <Button size="sm" variant="primary" icon="calendar" as={Link} to={draftLink}>
                  Review draft schedule
                </Button>
              )}
            </>
          }
        />

        {adminView && (
          <Modal
            open={advisorHistoryOpen}
            onClose={() => setAdvisorHistoryOpen(false)}
            icon="users"
            title="Advisor history"
            description={`Who has advised ${student.fullName.split(' ')[0]}, newest first`}
            width={480}
          >
            <AdvisorHistoryTimeline history={data.advisorHistory ?? []} label={null} />
          </Modal>
        )}

        <Modal
          open={seesHistory && scheduleHistory}
          onClose={() => setScheduleHistory(false)}
          icon="clock"
          title="Processing history"
          description={`Every time ${student.fullName.split(' ')[0]}'s schedule was processed or reopened, by whom and why`}
          width={620}
        >
          <StudentActivityHistory studentId={student._id} compact />
        </Modal>

        {coordinatorView && (
          <AssignAdvisorModal
            student={student}
            history={data.advisorHistory}
            open={assigning}
            onClose={() => setAssigning(false)}
            onDone={load}
          />
        )}
      </div>
    );
  }

  return (
    <div className="m04-details">
      {back}
      <StudentDetailsHeader
        student={student}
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

      {/* (The coordinator's advising-student view returns earlier: advisor history inside Reassign advisor, schedule
          history in the Processing history pop-up.) Advisors and administrators keep both tables here. */}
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
      {role === 'admin' && isAdvising && <StudentActivityHistory studentId={student._id} />}

      {isCoordinator && isAdvising && (
        <AssignAdvisorModal
          student={student}
          history={data.advisorHistory}
          open={assigning}
          onClose={() => setAssigning(false)}
          onDone={load}
        />
      )}
    </div>
  );
}
