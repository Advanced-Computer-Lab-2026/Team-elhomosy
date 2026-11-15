import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  PageHeader,
  Button,
  Card,
  CardHeader,
  KeyValue,
  Tag,
  Badge,
  StatusBadge,
  DataTable,
  EmptyState,
  Alert,
  Spinner,
  Note,
} from '../../../components/ui';
import { useAuth } from '../../../context/AuthContext';
import { errorMessage } from '../../../api/client';
import { ASSIGNMENT_ACTION_LABELS, formatDate, formatDateTime, majorLabel, pendingTypeLabel, reasonLabel } from '../../m05-advisors/utils';
import AssignAdvisorModal from '../../m05-advisors/components/AssignAdvisorModal';
import StudentScheduleCard from './StudentScheduleCard';
import StudentActivityHistory from '../../m01-auth/components/StudentActivityHistory';
import { studentTypeLabel } from '../utils';

const ACTION_TONES = { assigned: 'success', reassigned: 'info', unassigned: 'warning' };

/** A long email may wrap, but only right after the "@" (never in the middle of a word). */
const Email = ({ value }) => {
  const at = value.indexOf('@');
  return at === -1 ? value : (
    <span>
      {value.slice(0, at)}
      <wbr />@{value.slice(at + 1)}
    </span>
  );
};

/**
 * One student's details page, shared by:
 *   /students/:id              Module 4, req 9   (Coordinator, Administrator; every student)
 *   /advising-students/:id     Module 5, req 53  (Advisor; advising students only)
 * load(id) -> { student, advisorHistory }; list = { label, to } for the breadcrumb.
 * Shows the scheduling workflow (+ advising details for advising students), the student's academic data, their
 * weekly schedule (req 31) and, for advising students, the advisor history kept by req 14.
 * Coordinators can assign / reassign an advising student's advisor here (req 14). Administrators only read.
 */
export default function StudentDetailsView({ id, load: loadStudent, list }) {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [assigning, setAssigning] = useState(false);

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

  return (
    <>
      <PageHeader
        title={student.fullName}
        breadcrumbs={crumbs}
        subtitle={`${student.studentId} · ${student.email}`}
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
              <Button variant="primary" icon="grad" as={Link} to={historyLink}>
                Academic history
              </Button>
            )}
          </>
        }
      />

      <Card>
        <CardHeader title={isAdvising ? 'Advising' : 'Scheduling'} icon={isAdvising ? 'users' : 'layers'} />
        <div className="ot-grid ot-grid--4">
          <KeyValue label="Student type" value={<Tag>{studentTypeLabel(student.studentType)}</Tag>} />
          <KeyValue label="Workflow status" value={wf.status ? <StatusBadge status={wf.status} /> : '—'} />
          <KeyValue label="Blocking step" value={wf.blockingStep ?? 'None'} />
          <KeyValue label="Last update" value={formatDateTime(wf.updatedAt)} />
          {isAdvising ? (
            <>
              <KeyValue
                label="Assigned advisor"
                value={
                  student.advisor ? `${student.advisor.fullName}${student.advisor._id === user?._id ? ' (you)' : ''}` : <Badge tone="warning">Unassigned</Badge>
                }
              />
              <KeyValue label="Advisor email" value={student.advisor ? <Email value={student.advisor.email} /> : null} />
              <KeyValue
                label="Advising reason"
                value={
                  <div className="ot-row" style={{ gap: 4 }}>
                    {student.advisingReasons.length ? student.advisingReasons.map((r) => <Tag key={r}>{reasonLabel(r)}</Tag>) : '—'}
                  </div>
                }
              />
              <KeyValue
                label="Pending requests"
                value={wf.pendingRequestTypes.length ? wf.pendingRequestTypes.map(pendingTypeLabel).join(', ') : 'None'}
              />
            </>
          ) : (
            <KeyValue label="Study group" value={student.studyGroup} />
          )}
        </div>
      </Card>

      <Card>
        <CardHeader title="Student" icon="user" />
        <div className="ot-grid ot-grid--4">
          <KeyValue label="Student ID" value={<span className="ot-mono">{student.studentId}</span>} />
          <KeyValue label="GUC email" value={<Email value={student.email} />} />
          <KeyValue label="Faculty" value={student.faculty} />
          <KeyValue label="Major" value={majorLabel(student.major)} />
          <KeyValue label="Current semester" value={student.currentSemester} />
          {isAdvising && <KeyValue label="Study group" value={student.studyGroup} />}
          <KeyValue label="GPA" value={student.gpa != null ? student.gpa.toFixed(2) : '—'} />
          <KeyValue
            label="Academic standing"
            value={<Badge tone={student.academicStanding === 'probation' ? 'danger' : 'success'}>{student.academicStanding === 'probation' ? 'Probation' : 'Good standing'}</Badge>}
          />
          <KeyValue label="Completed hours" value={student.completedHours} />
          <KeyValue label="Enrollment status" value={student.enrollmentStatus === 'inactive' ? <Badge tone="neutral">Inactive</Badge> : 'Active'} />
          <KeyValue label="Account status" value={student.isActive ? <Badge tone="success">Active</Badge> : <Badge tone="neutral">Deactivated</Badge>} />
        </div>
        <Note>GUC GPA scale: 0.7 is the best and 5.0 the worst. A GPA of 3.70 or above means probation.</Note>
      </Card>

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
    </>
  );
}
