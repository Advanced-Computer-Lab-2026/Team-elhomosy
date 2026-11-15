import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Alert,
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  DataTable,
  EmptyState,
  KeyValue,
  Note,
  PageHeader,
  Spinner,
  StatusBadge,
  Tag,
  useToast,
} from '../../../components/ui';
import { errorMessage } from '../../../api/client.js';
import { useAuth } from '../../../context/AuthContext.jsx';
import PreferencesView from '../../m08-templates/components/PreferencesView';
import {
  addDraftCourse,
  createDraftSchedule,
  fetchDraftSchedule,
  removeDraftCourse,
  saveDraftSchedule,
  saveMandatoryCourses,
} from '../draftScheduleApi.js';
import MandatoryCoursesCard from '../components/MandatoryCoursesCard.jsx';
import EligibleCoursesCard from '../components/EligibleCoursesCard.jsx';
import CreditHoursSummary from '../components/CreditHoursSummary.jsx';
import { formatFull } from '../termUtils.js';

// Database value -> label used by StatusBadge (its colours live in config/statusTones.js)
const STATUS_LABELS = { draft: 'Draft', ready_for_review: 'Ready for Student Review', processed: 'Processed' };

const formatDateTime = (d) =>
  new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/**
 * MODULE 6, req 62 (advisors + coordinator): an advising student's draft schedule for the current term.
 * Shows the draft (or a "Create draft schedule" button) next to the student's scheduling preferences, which are
 * optional and never block creation. Reqs 63 and 70-74 build on this page.
 */
export default function DraftSchedulePage() {
  const { studentId } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [data, setData] = useState(null); // { student, term, schedule, preferences, canCreate }
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [toRemove, setToRemove] = useState(null); // req 72: the entry waiting for confirmation
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState('');

  const load = useCallback(() => {
    setError('');
    return fetchDraftSchedule(studentId)
      .then(setData)
      .catch((err) => setError(errorMessage(err)));
  }, [studentId]);

  useEffect(() => {
    setData(null);
    load();
  }, [load]);

  const create = async () => {
    setCreateError('');
    try {
      setCreating(true);
      await createDraftSchedule(studentId, data.term._id);
      toast('Draft schedule created');
      await load();
    } catch (err) {
      setCreateError(errorMessage(err));
    } finally {
      setCreating(false);
    }
  };

  // Req 63: save the chosen mandatory courses, then reload so every card stays in sync
  const saveMandatory = async (courseIds) => {
    try {
      await saveMandatoryCourses(studentId, courseIds, data.term._id);
    } catch (err) {
      throw new Error(errorMessage(err));
    }
    toast('Mandatory courses saved');
    await load();
  };

  // Req 71: add an eligible non-mandatory course, then reload
  const addCourse = async (courseId) => {
    try {
      await addDraftCourse(studentId, courseId, data.term._id);
    } catch (err) {
      throw new Error(errorMessage(err));
    }
    toast('Course added to the draft');
    await load();
  };

  // Req 72: remove a non-mandatory course after confirmation, then reload
  const confirmRemove = async () => {
    setRemoveError('');
    try {
      setRemoving(true);
      await removeDraftCourse(studentId, toRemove.course._id, data.term._id);
      toast(`${toRemove.course.code} removed from the draft`);
      setToRemove(null);
      await load();
    } catch (err) {
      setRemoveError(errorMessage(err));
      setToRemove(null);
    } finally {
      setRemoving(false);
    }
  };

  // Req 74: save the draft as it is (even if incomplete), then leave; the advisor continues it later
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const saveDraft = async () => {
    setSaveError('');
    try {
      setSaving(true);
      await saveDraftSchedule(studentId, data.term._id);
      toast('Draft saved. You can continue it later.');
      // Back to the student's page: Students for the coordinator, Advising students for an advisor
      navigate(user?.role === 'coordinator' ? `/students/${studentId}` : `/advising-students/${studentId}`);
    } catch (err) {
      setSaveError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const student = data?.student;
  // Coordinators reach students through the Students page, advisors through Advising students.
  const base =
    user?.role === 'coordinator'
      ? { label: 'Students', to: '/students' }
      : { label: 'Advising students', to: '/advising-students' };
  const crumbs = [base, { label: student?.fullName ?? 'Student', to: `${base.to}/${studentId}` }, { label: 'Draft schedule' }];

  if (error) {
    return (
      <>
        <PageHeader title="Draft schedule" breadcrumbs={crumbs} />
        <Alert tone="danger" title="Could not load the draft schedule">
          {error}
        </Alert>
      </>
    );
  }
  if (!data) return <Spinner />;

  const { term, schedule, preferences, canCreate } = data;
  const entries = schedule?.entries ?? [];
  const totalHours = entries.reduce((sum, e) => sum + (e.course?.creditHours || 0), 0);

  return (
    <>
      <PageHeader
        title={`${student.fullName}'s draft schedule`}
        subtitle={`${student.student.studentId} · ${term.name}`}
        breadcrumbs={crumbs}
      />

      <Card>
        <CardHeader
          title="Draft schedule"
          icon="calendar"
          action={
            schedule ? (
              <div className="ot-row">
                <StatusBadge status={STATUS_LABELS[schedule.status] ?? schedule.status} />
                {schedule.status === 'draft' && (
                  <Button size="sm" icon="check" loading={saving} onClick={saveDraft}>
                    Save draft
                  </Button>
                )}
              </div>
            ) : null
          }
        />

        {createError && (
          <Alert tone="danger" title="Could not create the draft">
            {createError}
          </Alert>
        )}

        {!schedule && canCreate && (
          <Alert tone="warning" title={`Advising deadline: ${formatFull(term.advisingDeadline)}`}>
            Drafts for {term.name} can only be created before this date.
          </Alert>
        )}

        {!schedule && canCreate && (
          <EmptyState
            icon="calendar"
            title="No draft yet"
            description={`Create an open draft to start building ${student.fullName}'s schedule for ${term.name}.`}
            action={
              <Button variant="primary" icon="plus" loading={creating} onClick={create}>
                Create draft schedule
              </Button>
            }
          />
        )}

        {!schedule && !canCreate && (
          <EmptyState
            icon="clock"
            title="Advising is closed for this term"
            description={`The advising deadline for ${term.name} was ${formatFull(term.advisingDeadline)}, so a new draft can no longer be created.`}
          />
        )}

        {schedule && (
          <div className="ot-col" style={{ gap: 'var(--space-4)' }}>
            <div className="ot-grid ot-grid--4">
              <KeyValue label="Term" value={term.name} />
              <KeyValue label="Courses" value={entries.length} />
              <KeyValue label="Credit hours" value={totalHours} />
              <KeyValue label="Last saved" value={schedule.updatedAt ? formatDateTime(schedule.updatedAt) : '—'} />
            </div>
            {data.credit && <CreditHoursSummary credit={data.credit} />}
            {saveError && (
              <Alert tone="danger" title="Could not save the draft">
                {saveError}
              </Alert>
            )}
            {schedule.status === 'draft' &&
              (data.issues?.length ? (
                <Alert tone="warning" title={`Still to do (${data.issues.length})`}>
                  <ul>
                    {data.issues.map((i, n) => (
                      <li key={n}>{i.message}</li>
                    ))}
                  </ul>
                </Alert>
              ) : (
                <Note>Nothing missing: the schedule can be marked Ready for Student Review.</Note>
              ))}
            {removeError && (
              <Alert tone="danger" title="Could not remove the course">
                {removeError}
              </Alert>
            )}
            <DataTable
              caption="Courses in this draft"
              rows={entries}
              rowKey={(e) => e.course?._id ?? e.offering}
              columns={[
                { key: 'code', header: 'Code', width: 120, render: (e) => <Tag>{e.course?.code}</Tag> },
                { key: 'name', header: 'Course', render: (e) => e.course?.name ?? '—' },
                { key: 'hours', header: 'Credit hours', width: 130, align: 'right', render: (e) => e.course?.creditHours ?? '—' },
                { key: 'mandatory', header: 'Mandatory', width: 140, render: (e) => (e.isMandatory ? <Tag>Mandatory</Tag> : '—') },
                {
                  key: 'action',
                  header: 'Action',
                  width: 120,
                  render: (e) =>
                    !e.isMandatory && schedule.status === 'draft' ? (
                      <Button size="sm" variant="ghost" icon="trash" onClick={() => setToRemove(e)}>
                        Remove
                      </Button>
                    ) : (
                      '—'
                    ),
                },
              ]}
              empty={
                <EmptyState
                  icon="book"
                  title="No courses yet"
                  description="Courses added to this draft will appear here, mandatory courses first."
                />
              }
            />
          </div>
        )}
      </Card>

      {schedule && (
        <MandatoryCoursesCard
          courses={data.mandatoryCourses ?? []}
          allowance={data.credit?.limit ?? 0}
          otherHours={entries.filter((e) => !e.isMandatory).reduce((s, e) => s + (e.course?.creditHours || 0), 0)}
          editable={schedule.status === 'draft'}
          onSave={saveMandatory}
        />
      )}

      {schedule && (
        <EligibleCoursesCard
          courses={data.eligibleCourses ?? []}
          termName={term.name}
          editable={schedule.status === 'draft'}
          allowance={data.credit?.limit ?? 0}
          usedHours={data.credit?.usedHours ?? 0}
          onAdd={addCourse}
        />
      )}

      <Card>
        <CardHeader
          title="Scheduling preferences"
          icon="sliders"
          action={preferences?.updatedAt ? <Tag>Updated {formatDateTime(preferences.updatedAt)}</Tag> : null}
        />
        <PreferencesView preferences={preferences} />
        <Note>Wishes only: mandatory courses, prerequisites, capacity and credit-hour rules always come first.</Note>
      </Card>

      <ConfirmDialog
        open={Boolean(toRemove)}
        onClose={() => setToRemove(null)}
        onConfirm={confirmRemove}
        loading={removing}
        title={`Remove ${toRemove?.course?.code ?? 'course'} from the draft?`}
        confirmLabel="Remove course"
      >
        Its lecture, tutorial and lab seats (if any) are given back. You can add it again later if it is still eligible.
      </ConfirmDialog>
    </>
  );
}