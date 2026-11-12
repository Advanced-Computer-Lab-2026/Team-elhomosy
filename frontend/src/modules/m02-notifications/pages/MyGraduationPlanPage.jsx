import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Card,
  CardHeader,
  DataTable,
  EmptyState,
  KeyValue,
  Note,
  PageHeader,
  Spinner,
  StatusBadge,
  Tag,
} from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { fetchMyExitExams, fetchMyGraduationPlan } from '../api';

/**
 * MODULE 2: Graduation plan (advising students).
 *   Req 114: my ACCEPTED graduation plan. It appears only after the Coordinator accepts it; drafts and plans still
 *            under review are never shown here.
 *   Req 115: the status and Coordinator response of my exit-exam request(s).
 */

const date = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const hoursText = (h) => (h ? `${h} credit hour${h === 1 ? '' : 's'}` : '');

function PlanSection({ plan }) {
  if (!plan) {
    return (
      <Card>
        <CardHeader title="Accepted graduation plan" icon="grad" />
        <EmptyState
          icon="grad"
          title="No accepted graduation plan yet"
          description="Your advisor prepares your graduation plan and the Coordinator reviews it. It appears here once the Coordinator accepts it."
        />
      </Card>
    );
  }

  return (
    <div className="ot-col">
      <Card>
        <CardHeader title="Accepted graduation plan" icon="grad" action={<StatusBadge status="Accepted" />} />
        <div className="ot-grid ot-grid--4">
          <KeyValue label="Accepted on" value={date(plan.acceptedAt)} icon="checkCircle" />
          <KeyValue label="Prepared by" value={plan.advisor?.fullName} icon="user" />
          <KeyValue label="Remaining courses" value={plan.totalCourses} icon="book" />
          <KeyValue label="Terms" value={plan.terms.length} icon="calendar" />
        </div>
        <div style={{ marginTop: 'var(--space-3)' }}>
          <Note>The Coordinator accepted this plan: you are expected to graduate within one year if you follow it.</Note>
        </div>
        {plan.coordinatorNotes && (
          <div style={{ marginTop: 'var(--space-3)' }}>
            <KeyValue label="Note from the Coordinator" value={plan.coordinatorNotes} icon="mail" />
          </div>
        )}
        {plan.exitExamCourse && (
          <div style={{ marginTop: 'var(--space-3)' }}>
            <Note>
              {plan.exitExamCourse.code}
              {plan.exitExamCourse.name ? ` (${plan.exitExamCourse.name})` : ''} is covered by an approved exit exam, so it is not placed in a term.
            </Note>
          </div>
        )}
      </Card>

      {plan.terms.map((term) => (
        <Card key={`${term.season}-${term.year}`}>
          <CardHeader
            title={`${term.season} ${term.year}`}
            icon="calendar"
            action={<Tag>{[`${term.courses.length} course${term.courses.length === 1 ? '' : 's'}`, hoursText(term.hours)].filter(Boolean).join(' · ')}</Tag>}
          />
          <DataTable
            caption={`Courses planned for ${term.season} ${term.year}`}
            rowKey="code"
            rows={term.courses}
            columns={[
              { key: 'code', header: 'Code', render: (c) => <span className="ot-mono">{c.code}</span> },
              { key: 'name', header: 'Course', render: (c) => c.name ?? '—' },
              { key: 'hours', header: 'Credit hours', align: 'right', render: (c) => c.creditHours ?? '—' },
            ]}
            empty={<EmptyState icon="book" title="No courses in this term" />}
          />
        </Card>
      ))}
    </div>
  );
}

function ExitExamSection({ items }) {
  return (
    <Card>
      <CardHeader title="Exit-exam requests" icon="file" />
      <DataTable
        caption="My exit-exam requests"
        rows={items}
        columns={[
          {
            key: 'course',
            header: 'Course',
            render: (r) => (
              <div className="ot-col" style={{ gap: 2 }}>
                <span className="ot-mono">{r.course.code}</span>
                {r.course.name && <span className="ot-muted" style={{ fontSize: 12 }}>{r.course.name}</span>}
              </div>
            ),
          },
          { key: 'requested', header: 'Requested', render: (r) => `${date(r.requestedAt)}${r.requestedBy ? ` by ${r.requestedBy}` : ''}` },
          { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
          {
            key: 'response',
            header: 'Coordinator response',
            render: (r) =>
              r.status === 'Pending' ? (
                <span className="ot-muted">Waiting for the Coordinator</span>
              ) : (
                <div className="ot-col" style={{ gap: 2 }}>
                  <span>{r.coordinatorNotes || 'No note'}</span>
                  <span className="ot-muted" style={{ fontSize: 12 }}>
                    {date(r.decidedAt)}
                    {r.decidedBy ? ` · ${r.decidedBy}` : ''}
                  </span>
                </div>
              ),
          },
          {
            key: 'meaning',
            header: 'What it means',
            render: (r) =>
              r.status === 'Approved'
                ? 'You take an exit exam instead of repeating the course.'
                : r.status === 'Rejected'
                  ? 'The course must be placed in a term of your plan.'
                  : 'Your advisor will place the course once it is decided.',
          },
        ]}
        empty={
          <EmptyState
            icon="file"
            title="No exit-exam request"
            description="Your advisor can request an exit exam when your only remaining failed course cannot be repeated in time."
          />
        }
      />
    </Card>
  );
}

export default function MyGraduationPlanPage() {
  const [plan, setPlan] = useState(null);
  const [exams, setExams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [p, e] = await Promise.all([fetchMyGraduationPlan(), fetchMyExitExams()]);
      setPlan(p);
      setExams(e);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <>
      <PageHeader title="Graduation plan" subtitle="Your accepted graduation plan and the status of your exit-exam requests." />
      {error && (
        <Alert tone="danger" title="Could not load your graduation plan">
          {error}
        </Alert>
      )}
      {loading ? (
        <div className="ot-row" style={{ justifyContent: 'center', padding: 'var(--space-6)' }}>
          <Spinner />
        </div>
      ) : (
        !error && (
          <div className="ot-col">
            <PlanSection plan={plan} />
            <ExitExamSection items={exams} />
          </div>
        )
      )}
    </>
  );
}
