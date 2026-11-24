import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Button, DataTable, EmptyState, Modal, PageHeader, StatusBadge } from '../../../components/ui';
import { useAuth } from '../../../context/AuthContext';
import { errorMessage } from '../../../api/client';
import WeekGrid from '../../m08-templates/components/WeekGrid';
import { toWeekSessions } from '../../m09-schedules/schedule';
import { fetchStudentSchedule } from '../../m04-students/api';
import { fetchEligibility } from '../../m10-academic/api';
import { PROBATION_GPA } from '../../m10-academic/recordLabels';
import { fetchAdvisingStudent } from '../api';
import { fetchDraftSchedule } from '../../m06-catalogue/draftScheduleApi';
import { currentStepLink } from '../../m09-schedules/components/StudentScheduleSteps';
import { ASSIGNMENT_ACTION_LABELS, formatDate, majorLabel } from '../utils';
import '../advising-student.css';

/**
 * MODULE 5 (req 53): one advising student's details for an Advisor (/advising-students/:id). Its own layout; the
 * coordinator's Student details (Module 4's StudentDetailsView) is not used here and stays as it is.
 *   header  "Advising students ›" · name · status · On probation · "Updated …" · Preferences / Draft / Academic history
 *   card    the blocking step (+ the one action when it is mine), "Student" and "Academic standing" lists, the week
 * Same data as before: the student + advisor history (req 53), eligibility (Module 10, req 59), the schedule (req 31).
 */

const firstName = (s) => s.fullName?.split(' ')[0] ?? 'The student';

/** The stored blocking step -> one sentence + the advisor's action (only when it is the viewing advisor's student). */
function blockingOf(student, { mine, draftLink, scheduleId }) {
  const step = student.workflow?.blockingStep;
  if (!step) return null;
  const name = firstName(student);
  const id = encodeURIComponent(student.studentId);
  const advisorStep = /^advisor must/i.test(step);
  let explain = '';
  let action = null;
  if (/slot-change request/i.test(step)) {
    explain = `${name}'s schedule stays on hold until you accept or reject it.`;
    action = { label: 'Review request', to: `/slot-change-requests?status=pending&search=${id}` };
  } else if (/mark (the schedule|it) ready/i.test(step)) {
    explain = `${name} can't review the schedule until it is marked ready.`;
    action = { label: 'Mark ready', to: scheduleId ? `/advising-schedules/${scheduleId}` : `/advising-schedules?search=${id}` };
  } else if (/finish the draft|choose/i.test(step)) {
    explain = 'Choose the remaining groups so the draft can be marked ready.';
    action = { label: 'Choose groups', to: scheduleId ? `/assign-groups?open=${scheduleId}` : '/assign-groups' };
  } else if (/create the draft/i.test(step)) {
    explain = `${name} has no schedule until the draft is created.`;
    action = draftLink ? { label: 'Create draft', to: draftLink } : null;
  } else if (/^student /i.test(step)) {
    explain = `${name} is checking the schedule and may ask for slot changes.`;
  } else if (/^coordinator /i.test(step)) {
    explain = 'The coordinator has to do this before anyone else can continue.';
  }
  return { step, explain, action: advisorStep && mine ? action : null };
}

/** One labelled row: label (muted, 150px) · value (600) with optional muted parts after " · ". */
function Row({ label, value, rest, tone, title, children }) {
  return (
    <div className="m05-sd-row">
      <dt>{label}</dt>
      <dd>
        <span className={`m05-sd-row__value${tone ? ` is-${tone}` : ''}`} title={title}>
          {value ?? '—'}
          {rest && <span className="m05-sd-row__rest">{` · ${rest}`}</span>}
        </span>
        {children}
      </dd>
    </div>
  );
}

function AdvisorHistoryModal({ open, onClose, history }) {
  return (
    <Modal open={open} onClose={onClose} icon="clock" title="Advisor history" width={720}>
      <DataTable
        caption="Advisor history"
        rows={history}
        columns={[
          { key: 'createdAt', header: 'Date', render: (h) => formatDate(h.createdAt) },
          { key: 'action', header: 'Action', render: (h) => ASSIGNMENT_ACTION_LABELS[h.action] ?? h.action },
          { key: 'advisor', header: 'Advisor', render: (h) => h.advisor?.fullName ?? '—' },
          { key: 'reason', header: 'Reason', render: (h) => h.reason ?? '—' },
          { key: 'performedBy', header: 'By', render: (h) => h.performedBy?.fullName ?? '—' },
        ]}
      />
    </Modal>
  );
}

function Skeleton() {
  return (
    <div className="m05-sd" role="status" aria-label="Loading">
      <span className="m05-sd-skel" style={{ width: 140, height: 14 }} />
      <span className="m05-sd-skel" style={{ width: 260, height: 30 }} />
      <span className="m05-sd-skel" style={{ width: 320, height: 18 }} />
      <span className="m05-sd-skel" style={{ width: '100%', height: 420, borderRadius: 16, marginTop: 8 }} />
    </div>
  );
}

export default function AdvisingStudentView({ id }) {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null); // { message, notFound }
  const [eligibility, setEligibility] = useState(null);
  const [schedule, setSchedule] = useState(undefined); // undefined = loading, null = none
  const [scheduleError, setScheduleError] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [stepLink, setStepLink] = useState(null); // "Schedule": the page of the step this student is on

  const load = useCallback(() => {
    setError(null);
    setData(null);
    fetchAdvisingStudent(id)
      .then(setData)
      .catch((err) => setError({ message: errorMessage(err), notFound: err?.response?.status === 404 }));
  }, [id]);
  useEffect(() => load(), [load]);

  const student = data?.student;
  const sid = student?._id;
  // Req 59 (Module 10): allowance + bachelor eligibility; if it fails, those two rows show "—"
  useEffect(() => {
    if (!sid) return undefined;
    let alive = true;
    setEligibility(null);
    fetchEligibility(sid)
      .then((e) => alive && setEligibility(e))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [sid]);
  // Req 31: the student's current weekly schedule
  useEffect(() => {
    if (!sid) return undefined;
    let alive = true;
    setSchedule(undefined);
    setScheduleError('');
    fetchStudentSchedule(sid)
      .then((s) => alive && setSchedule(s))
      .catch((err) => alive && setScheduleError(errorMessage(err)));
    return () => {
      alive = false;
    };
  }, [sid]);

  // "Schedule" opens the current step of the student's schedule (Choose courses / Assign groups / Review & process).
  // Only the student's own advisor may open the draft (the API answers 403 to others), so only then is it asked.
  const mineId = student && student.advisor?._id === user?._id ? student._id : null;
  useEffect(() => {
    if (!mineId) return undefined;
    let alive = true;
    fetchDraftSchedule(mineId)
      .then((d) => {
        if (!alive) return;
        const entries = d.schedule?.entries ?? [];
        setStepLink(
          currentStepLink({
            studentId: mineId,
            scheduleId: d.schedule?._id,
            scheduleStatus: d.schedule?.status,
            courseCount: entries.length,
            groupsComplete: !(d.issues ?? []).some((i) => i.type === 'missing_slot'),
          })
        );
      })
      .catch(() => {}); // the button then opens step 1 (Choose courses)
    return () => {
      alive = false;
    };
  }, [mineId]);

  const back = (
    <Link to="/advising-students" className="m05-sd-back">
      Advising students ›
    </Link>
  );

  if (error) {
    return (
      <div className="m05-sd">
        {back}
        <PageHeader title={error.notFound ? 'Student not found' : 'Advising student'} />
        {error.notFound ? (
          <EmptyState
            icon="users"
            title="Student not found"
            description="This advising student doesn't exist or is no longer an advising student."
            action={
              <Button size="sm" as={Link} to="/advising-students">
                Advising students
              </Button>
            }
          />
        ) : (
          <Alert tone="danger" title="Could not load this student">
            {error.message}{' '}
            <Button size="sm" variant="secondary" onClick={load}>
              Try again
            </Button>
          </Alert>
        )}
      </div>
    );
  }
  if (!student) return <Skeleton />;

  const wf = student.workflow ?? {};
  const onProbation = student.academicStanding === 'probation';
  const mine = Boolean(student.advisor?._id) && student.advisor._id === user?._id;
  const draftLink = mine ? `/advising-students/${student._id}/draft-schedule` : null;
  const blocking = blockingOf(student, { mine, draftLink, scheduleId: schedule?._id });

  // the current advisor's latest assignment, from the history (req 14)
  const history = data.advisorHistory ?? [];
  const sorted = [...history].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const current = student.advisor ? sorted.find((h) => h.advisor?._id === student.advisor._id && h.action !== 'unassigned') : null;

  const sessions = schedule ? toWeekSessions(schedule) : [];
  const credits = (schedule?.courses ?? []).reduce((sum, c) => sum + (c.credits || 0), 0);
  const courseCount = schedule?.courses?.length ?? 0;

  const bachelor =
    eligibility?.bachelorEligible == null
      ? null
      : eligibility.bachelorEligible
        ? { value: 'Eligible', tone: 'success', rest: /^Eligible \((.+)\)$/.exec(eligibility.bachelorEligibility ?? '')?.[1] }
        : { value: 'Not yet', rest: eligibility.bachelorReasons?.[0] };
  const reduced = eligibility?.onProbation && eligibility?.standardAllowance != null && eligibility.standardAllowance !== eligibility.creditAllowance;

  return (
    <div className="m05-sd">
      {back}
      <PageHeader
        className="m05-sd-head"
        title={student.fullName}
        subtitle={
          <span className="m05-sd-status">
            {wf.status && <StatusBadge status={wf.status} />}
            {onProbation && <span className="m05-sd-pill">On probation</span>}
            {wf.updatedAt && <span className="m05-sd-muted">{`Updated ${formatDate(wf.updatedAt)}`}</span>}
          </span>
        }
        actions={
          <>
            <Button icon="sliders" as={Link} to={`/advising-students/${student._id}/preferences`}>
              Preferences
            </Button>
            {draftLink && (
              <Button icon="calendar" as={Link} to={stepLink ?? draftLink}>
                Schedule
              </Button>
            )}
            <Button icon="grad" as={Link} to={`/advising-students/${student._id}/academic-history?from=advising-students`}>
              Academic history
            </Button>
          </>
        }
      />

      <section className="m05-sd-card">
        {blocking && (
          <div className="m05-sd-block">
            <div className="m05-sd-block__text">
              <span className="m05-sd-block__label">Blocking step</span>
              <strong className="m05-sd-block__step">{blocking.step}</strong>
              {blocking.explain && <span className="m05-sd-muted">{blocking.explain}</span>}
            </div>
            {blocking.action && (
              <Button variant="primary" as={Link} to={blocking.action.to}>
                {blocking.action.label}
              </Button>
            )}
          </div>
        )}

        <div className="m05-sd-lists">
          <section aria-labelledby="m05-sd-student">
            <h2 id="m05-sd-student" className="m05-sd-h2">
              Student
            </h2>
            <dl className="m05-sd-dl">
              <Row label="Student ID" value={<span className="ot-mono">{student.studentId}</span>} />
              <Row label="Email" value={student.email} title={student.email} />
              <Row label="Program" value={[student.faculty, majorLabel(student.major), `semester ${student.currentSemester}`].filter(Boolean).join(' · ')} />
              <Row label="Study group" value={student.studyGroup || '—'} />
              <Row label="Advisor" value={student.advisor ? `${student.advisor.fullName}${mine ? ' (you)' : ''}` : 'Unassigned'} tone={student.advisor ? null : 'warning'}>
                {(current || history.length > 1) && (
                  <span className="m05-sd-row__sub">
                    {current && `Since ${formatDate(current.createdAt)}${current.performedBy?.fullName ? ` · assigned by ${current.performedBy.fullName}` : ''}`}
                    {history.length > 1 && (
                      <button type="button" className="m05-sd-link" onClick={() => setHistoryOpen(true)}>
                        {`History (${history.length})`}
                      </button>
                    )}
                  </span>
                )}
              </Row>
            </dl>
          </section>

          <section aria-labelledby="m05-sd-academic">
            <h2 id="m05-sd-academic" className="m05-sd-h2">
              Academic standing
            </h2>
            <dl className="m05-sd-dl">
              <Row
                label="GPA"
                value={student.gpa != null ? Number(student.gpa).toFixed(2) : '—'}
                tone={onProbation ? 'danger' : null}
                rest={onProbation ? `limit ${PROBATION_GPA.toFixed(2)} on probation` : null}
              />
              <Row label="Completed" value={student.completedHours != null ? `${student.completedHours} credit hours` : '—'} />
              <Row
                label="Allowance this term"
                value={eligibility?.creditAllowance != null ? `${eligibility.creditAllowance} h` : '—'}
                rest={reduced ? `${eligibility.standardAllowance} − 25% probation` : null}
              />
              <Row label="Bachelor" value={bachelor?.value ?? '—'} tone={bachelor?.tone} rest={bachelor?.rest} title={bachelor?.rest} />
            </dl>
          </section>
        </div>

        <section className="m05-sd-week" aria-labelledby="m05-sd-week">
          <div className="m05-sd-week__head">
            <h2 id="m05-sd-week" className="m05-sd-h2">
              Weekly schedule
            </h2>
            {sessions.length > 0 && (
              <span className="m05-sd-muted">{[`${courseCount} course${courseCount === 1 ? '' : 's'}`, `${credits} credit hours`, schedule.term?.name].filter(Boolean).join(' · ')}</span>
            )}
          </div>
          {scheduleError && <Alert tone="danger" title="Could not load the schedule">{scheduleError}</Alert>}
          {!scheduleError && schedule === undefined && <span className="m05-sd-skel" style={{ width: '100%', height: 300, borderRadius: 16 }} />}
          {!scheduleError && schedule !== undefined && sessions.length === 0 && (
            <EmptyState
              icon="calendar"
              title="No schedule yet"
              description={draftLink ? `Build ${firstName(student)}'s draft schedule to start.` : "This student's advisor hasn't built the schedule yet."}
              action={
                draftLink ? (
                  <Button size="sm" icon="calendar" as={Link} to={draftLink}>
                    Draft schedule
                  </Button>
                ) : null
              }
            />
          )}
          {!scheduleError && sessions.length > 0 && (
            <div className="m05-sd-grid">
              <WeekGrid sessions={sessions} showRooms />
            </div>
          )}
        </section>
      </section>

      <AdvisorHistoryModal open={historyOpen} onClose={() => setHistoryOpen(false)} history={sorted} />
    </div>
  );
}
