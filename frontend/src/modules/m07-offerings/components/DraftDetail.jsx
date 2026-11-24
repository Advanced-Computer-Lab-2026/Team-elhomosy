import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Badge, Button, ConfirmDialog, Icon, TriageDetail, TriageMessage, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { fetchDraft } from '../api';
import { TYPE_LABEL } from '../groupText';
import { fetchAdvisingSchedule, markScheduleReady } from '../../m09-schedules/advisingSchedules';
import CourseChooser from './CourseChooser';
import StudentScheduleSteps from '../../m09-schedules/components/StudentScheduleSteps';

/**
 * MODULE 7, reqs 75-78 (+ 80): the right side of Assign groups, one advising student's draft.
 *   header    name + Draft · ID · major + semester · Advisor · "Student profile ›"
 *   progress  "x of y courses ready" + a thin bar
 *   courses   the course being worked on is open in place (CourseChooser); the others are closed blocks with
 *             what is missing and one secondary "Choose groups" button (only one course open at a time)
 *   bar       what is left + "Mark ready for student review" (req 80, the same call as the Advising schedule
 *             details page) + "Next: review & process" (primary) once every course has its groups
 * A schedule that is no longer a draft (opened through ?schedule=) shows ONE alert at the top and read-only courses.
 */

const TYPES = ['lecture', 'tutorial', 'lab'];

// Who may mark a draft ready (POST /schedules/advising-schedules/:id/ready): the Coordinator, and an Advisor who is
// still in the advising system (the backend answers 403 to one who was removed, req 12).
const canMarkReadyAs = (user) => user?.role === 'coordinator' || (user?.role === 'advisor' && user.advisor?.inAdvisingSystem !== false);

function ProgressLine({ done, total }) {
  const percent = total ? Math.round((done / total) * 100) : 0;
  return (
    <div className="m07-progress">
      <strong>{`${done} of ${total} course${total === 1 ? '' : 's'} ready`}</strong>
      <span className="m07-progress__bar" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-label="Courses ready">
        <span style={{ width: `${percent}%` }} />
      </span>
    </div>
  );
}

/** A closed course: code + name, what is chosen / missing, one secondary button. */
function ClosedCourse({ entry, onOpen, readOnly = false }) {
  return (
    <section className="m07-course" aria-label={`${entry.course.code} ${entry.course.name}`}>
      <div className="m07-course__head">
        <span className="m07-course__title">
          <strong className="ot-mono">{entry.course.code}</strong> {entry.course.name}
        </span>
        {!readOnly && (
          <Button size="sm" variant="secondary" onClick={onOpen}>
            {entry.complete ? 'Change groups' : 'Choose groups'}
          </Button>
        )}
      </div>
      <span className="m07-course__needs">
        {TYPES.filter((t) => entry.needs?.[t]).map((t) =>
          entry[t] ? (
            <span key={t} className="m07-need is-ok">
              <Icon name="check" size={13} />
              {`${TYPE_LABEL[t]} ${entry[t].groupNumber}`}
            </span>
          ) : (
            <span key={t} className="m07-need is-todo">
              <span className="m07-need__ring" aria-hidden="true" />
              {`${TYPE_LABEL[t]} not chosen`}
            </span>
          )
        )}
      </span>
    </section>
  );
}

export default function DraftDetail({ scheduleId, user, onChanged, onMarkedReady }) {
  const toast = useToast();
  const [schedule, setSchedule] = useState(null);
  const [error, setError] = useState('');
  const [advisorName, setAdvisorName] = useState(null);
  const [openCourse, setOpenCourse] = useState(null); // course id open in place
  const [confirmReady, setConfirmReady] = useState(false);
  const [marking, setMarking] = useState(false);
  const [readyError, setReadyError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setSchedule(null);
    setError('');
    setReadyError('');
    setOpenCourse(null);
    fetchDraft(scheduleId)
      .then((s) => {
        if (cancelled) return;
        setSchedule(s);
        setOpenCourse(s.entries.find((e) => !e.complete)?.course._id ?? null); // start on the first unfinished course
      })
      .catch((err) => !cancelled && setError(errorMessage(err)));
    return () => {
      cancelled = true;
    };
  }, [scheduleId]);

  // The draft API has no advisor: an Advisor only sees their own students; the Coordinator gets it from Module 9.
  useEffect(() => {
    let cancelled = false;
    setAdvisorName(null);
    if (user?.role === 'advisor') {
      setAdvisorName(user.fullName ?? null);
      return undefined;
    }
    fetchAdvisingSchedule(scheduleId)
      .then((res) => !cancelled && setAdvisorName(res.schedule?.advisor?.fullName ?? 'Unassigned'))
      .catch(() => {}); // the fact is just left out
    return () => {
      cancelled = true;
    };
  }, [scheduleId, user]);

  if (error) return <TriageMessage error={error} title="Could not open this draft" />;
  if (!schedule) return <DraftSkeleton />;

  const st = schedule.student;
  const isDraft = schedule.status === 'draft';
  const STATUS = { ready_for_review: 'Ready for Student Review', processed: 'Processed' };
  const firstName = st.fullName?.split(' ')[0] ?? 'The student';
  const entries = schedule.entries;
  const todo = entries.filter((e) => !e.complete);
  const finished = entries.length > 0 && todo.length === 0;
  const canMarkReady = canMarkReadyAs(user);
  const isCoordinator = user?.role === 'coordinator';
  const profileLink = isCoordinator ? `/students/${st._id}` : `/advising-students/${st._id}`;
  const draftLink = isCoordinator ? `/students/${st._id}/draft-schedule` : `/advising-students/${st._id}/draft-schedule`;
  // the next unfinished course AFTER this one (never wrapping back to earlier ones)
  const nextAfter = (list, courseId) => list.slice(list.findIndex((e) => e.course._id === courseId) + 1).find((e) => !e.complete) ?? null;

  const afterSave = (courseId, updated) => {
    const current = updated ?? schedule;
    if (updated) {
      setSchedule(updated);
      onChanged?.(); // the list's "n courses left" changes
    }
    setOpenCourse(nextAfter(current.entries, courseId)?.course._id ?? null);
  };

  const markReady = async () => {
    setMarking(true);
    setReadyError('');
    try {
      await markScheduleReady(schedule._id);
      toast(`${st.fullName}'s schedule is ready for student review. Find it in Advising schedules.`);
      setConfirmReady(false);
      onMarkedReady?.(schedule._id);
    } catch (err) {
      setReadyError(errorMessage(err));
      setConfirmReady(false);
    } finally {
      setMarking(false);
    }
  };

  const left = todo.length;
  // (a draft with no courses never opens here: its row goes to Choose courses)
  const barText =
    left > 0
        ? `${left} course${left === 1 ? '' : 's'} still need${left === 1 ? 's' : ''} groups. ${firstName} sees the schedule only after you mark it ready.`
        : `All groups chosen. ${firstName} sees the schedule after you mark it ready.`;
  const blockedReason = left > 0 ? 'Choose the groups of every course first' : undefined;

  const decision = (
    <div className="m07-assignbar">
      <span className="m07-assignbar__text">
        {barText}
      </span>
      {canMarkReady ? (
        <Button
          variant="secondary"
          icon="check"
          loading={marking}
          disabled={!finished}
          title={blockedReason}
          onClick={() => setConfirmReady(true)}
        >
          Mark ready for student review
        </Button>
      ) : (
        !finished && (
          <Button variant="secondary" iconRight="arrowRight" as={Link} to={`/advising-schedules/${schedule._id}`}>
            Open schedule
          </Button>
        )
      )}
      {/* the next step of the journey (primary, rightmost) once every course has its groups */}
      {finished && (
        <Button variant="primary" iconRight="arrowRight" as={Link} to={`/advising-schedules/${schedule._id}`}>
          Next: review & process
        </Button>
      )}
    </div>
  );

  return (
    <>
      <TriageDetail
        title={
          <span className="m07-ag-title">
            {st.fullName}
            <Badge tone="neutral" dot={false}>
              Draft
            </Badge>
          </span>
        }
        subtitle={
          <span className="m07-ag-facts">
            <span className="m07-ag-fact">
              <Icon name="user" size={14} />
              <span className="ot-mono">{st.studentId}</span>
            </span>
            <span className="m07-ag-fact">
              <Icon name="grad" size={14} />
              {`${st.major} · semester ${st.semester}`}
            </span>
            {advisorName && (
              <span className="m07-ag-fact">
                <Icon name="userPlus" size={14} />
                {`Advisor: ${advisorName}`}
              </span>
            )}
          </span>
        }
        status={
          <Link to={profileLink} className="m07-ag-profile">
            Student profile ›
          </Link>
        }
        decision={isDraft ? decision : null}
      >
        <div className="m07-ag-body">
          {/* the student's steps (compact: the header above already shows the name and status) */}
          <StudentScheduleSteps
            compact
            student={st}
            scheduleId={schedule._id}
            here={1}
            scheduleStatus={schedule.status}
            courseCount={entries.length}
            groupsComplete={finished}
            isCoordinator={isCoordinator}
          />
          {!isDraft && (
            <Alert tone="info" title={`Groups are locked because this schedule is ${STATUS[schedule.status] ?? schedule.status}.`}>
              <span className="m07-ag-lockactions">
                <Button size="sm" variant="primary" as={Link} to={`/advising-schedules/${schedule._id}`}>
                  Go to Review & process
                </Button>
                {schedule.status === 'processed' && (
                  <Button size="sm" variant="secondary" as={Link} to={`/advising-schedules/${schedule._id}?reopen=1`}>
                    Reopen draft
                  </Button>
                )}
              </span>
            </Alert>
          )}
          {readyError && (
            <Alert tone="danger" title="Not marked ready">
              {readyError} <Link to={`/advising-schedules/${schedule._id}`}>Open the schedule</Link> to see what to fix.
            </Alert>
          )}

          {entries.length > 0 && <ProgressLine done={schedule.completeCourses} total={entries.length} />}

          {entries.length === 0 ? (
            <div className="m07-ag-empty">
              <strong>No courses in this draft yet</strong>
              <Link to={draftLink}>Choose courses ›</Link>
            </div>
          ) : (
            <div className="m07-courses">
              {entries.map((e) =>
                isDraft && e.course._id === openCourse ? (
                  <CourseChooser
                    key={e.course._id}
                    scheduleId={schedule._id}
                    entry={e}
                    hasNext={Boolean(nextAfter(entries, e.course._id))}
                    onCancel={() => setOpenCourse(null)}
                    onSaved={(updated) => afterSave(e.course._id, updated)}
                  />
                ) : (
                  <ClosedCourse key={e.course._id} entry={e} readOnly={!isDraft} onOpen={() => setOpenCourse(e.course._id)} />
                )
              )}
            </div>
          )}
        </div>
      </TriageDetail>

      <ConfirmDialog
        open={confirmReady}
        onClose={() => !marking && setConfirmReady(false)}
        onConfirm={markReady}
        title="Mark ready for student review?"
        confirmLabel="Mark ready"
        tone="info"
        loading={marking}
      >
        {`${st.fullName} will be able to see this schedule (read-only) and ask for slot changes. After this, its groups can only change through slot-change requests.`}
      </ConfirmDialog>
    </>
  );
}

/** The right pane while a draft (or the list) loads: the same shape, so nothing jumps when it arrives. */
export function DraftSkeleton() {
  return (
    <div className="m07-ag-skel" role="status" aria-label="Loading">
      <span style={{ width: '40%', height: 26 }} />
      <span style={{ width: '60%', height: 16 }} />
      <span style={{ width: '70%', height: 34, marginTop: 12 }} />
      <span style={{ width: '100%', height: 12, marginTop: 8 }} />
      <span style={{ width: '100%', height: 88 }} />
      <span style={{ width: '100%', height: 88 }} />
      <span style={{ width: '100%', height: 88 }} />
    </div>
  );
}
