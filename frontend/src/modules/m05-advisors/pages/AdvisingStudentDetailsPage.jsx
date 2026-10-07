import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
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
import { fetchAdvisingStudent } from '../api';
import { ASSIGNMENT_ACTION_LABELS, formatDate, formatDateTime, pendingTypeLabel, reasonLabel } from '../utils';
import AssignAdvisorModal from '../components/AssignAdvisorModal';

const ACTION_TONES = { assigned: 'success', reassigned: 'info', unassigned: 'warning' };

/**
 * MODULE 5 (req 53): an advising student's advising details. ANY advisor may open ANY advising student.
 * Shows the student, why they are advised, their advisor + workflow status, and the advisor history kept by req 14.
 * Academic history (reqs 54-56, 61) is Module 10's page; we link to it with ?from=advising-students so its
 * breadcrumb comes back here. Coordinators can also assign / reassign the advisor from here (req 14).
 */
export default function AdvisingStudentDetailsPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [assigning, setAssigning] = useState(false);

  const load = useCallback(() => {
    setError('');
    return fetchAdvisingStudent(id)
      .then(setData)
      .catch((err) => setError(errorMessage(err)));
  }, [id]);

  useEffect(() => {
    setData(null);
    load();
  }, [load]);

  const student = data?.student;
  const crumbs = [{ label: 'Advising students', to: '/advising-students' }, { label: student?.fullName ?? 'Student' }];

  if (error) {
    return (
      <>
        <PageHeader title="Advising student" breadcrumbs={crumbs} />
        <Alert tone="danger">{error}</Alert>
        <div>
          <Button as={Link} to="/advising-students" icon="arrowLeft">
            Back to advising students
          </Button>
        </div>
      </>
    );
  }
  if (!student) return <Spinner />;

  const wf = student.workflow;
  const isCoordinator = user?.role === 'coordinator';

  return (
    <>
      <PageHeader
        title={student.fullName}
        req="53"
        breadcrumbs={crumbs}
        subtitle={`${student.studentId} · ${student.email}`}
        actions={
          <>
            {isCoordinator && (
              <Button icon={student.advisor ? 'swap' : 'userPlus'} onClick={() => setAssigning(true)}>
                {student.advisor ? 'Reassign advisor' : 'Assign advisor'}
              </Button>
            )}
            <Button icon="sliders" as={Link} to={`/advising-students/${student._id}/preferences`}>
              Preferences
            </Button>
            <Button variant="primary" icon="grad" as={Link} to={`/advising-students/${student._id}/academic-history?from=advising-students`}>
              Academic history
            </Button>
          </>
        }
      />

      <Card>
        <CardHeader title="Advising" icon="users" />
        <div className="ot-grid ot-grid--4">
          <KeyValue
            label="Assigned advisor"
            value={student.advisor ? `${student.advisor.fullName}${student.advisor._id === user?._id ? ' (you)' : ''}` : <Badge tone="warning">Unassigned</Badge>}
          />
          <KeyValue label="Workflow status" value={wf.status ? <StatusBadge status={wf.status} /> : '—'} />
          <KeyValue label="Blocking step" value={wf.blockingStep ?? 'None'} />
          <KeyValue label="Last update" value={formatDateTime(wf.updatedAt)} />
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
          <KeyValue label="Advisor email" value={student.advisor ? <span style={{ overflowWrap: 'anywhere' }}>{student.advisor.email}</span> : null} />
        </div>
      </Card>

      <Card>
        <CardHeader title="Student" icon="user" />
        <div className="ot-grid ot-grid--4">
          <KeyValue label="Student ID" value={<span className="ot-mono">{student.studentId}</span>} />
          <KeyValue label="GUC email" value={<span style={{ overflowWrap: 'anywhere' }}>{student.email}</span>} />
          <KeyValue label="Faculty" value={student.faculty} />
          <KeyValue label="Major" value={student.major} />
          <KeyValue label="Current semester" value={student.currentSemester} />
          <KeyValue label="Study group" value={student.studyGroup} />
          <KeyValue label="GPA" value={student.gpa != null ? student.gpa.toFixed(2) : '—'} />
          <KeyValue
            label="Academic standing"
            value={<Badge tone={student.academicStanding === 'probation' ? 'danger' : 'success'}>{student.academicStanding === 'probation' ? 'Probation' : 'Good standing'}</Badge>}
          />
          <KeyValue label="Completed hours" value={student.completedHours} />
          <KeyValue label="Enrollment status" value={student.enrollmentStatus === 'inactive' ? <Badge tone="neutral">Inactive</Badge> : 'Active'} />
        </div>
        <Note>GUC GPA scale: 0.7 is the best and 5.0 the worst. A GPA of 3.70 or above means probation.</Note>
      </Card>

      <Card>
        <CardHeader title="Advisor history" icon="clock" req="14" />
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

      <AssignAdvisorModal student={student} open={assigning} onClose={() => setAssigning(false)} onDone={load} />
    </>
  );
}
