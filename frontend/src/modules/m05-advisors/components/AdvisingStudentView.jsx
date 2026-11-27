import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import useCameFrom from '../../../hooks/useCameFrom';
import { Alert, BackLink, useSavedParent, Button, DataTable, EmptyState, Icon, Modal, PageHeader, StatusBadge, useToast } from '../../../components/ui';
import { useAuth } from '../../../context/AuthContext';
import { errorMessage } from '../../../api/client';
import WeekGrid from '../../m08-templates/components/WeekGrid';
import { toWeekSessions } from '../../m09-schedules/schedule';
import { fetchStudentSchedule } from '../../m04-students/api';
import { fetchEligibility } from '../../m10-academic/api';
import { PROBATION_GPA } from '../../m10-academic/recordLabels';
import { fetchAdvisingStudent } from '../api';
import { createDraftSchedule, fetchDraftSchedule } from '../../m06-catalogue/draftScheduleApi';
import StudentScheduleSteps from '../../m09-schedules/components/StudentScheduleSteps';
import { fetchStudentPreferences } from '../../m08-templates/api';
import { rankedKinds } from '../../m08-templates/preferences';
import PreferencesModal from './PreferencesModal';
import { continueAction } from '../journey/continueAction';
import { invalidateAdvisingData } from '../journey/queue';
import { ASSIGNMENT_ACTION_LABELS, formatDate, majorLabel, reasonLabel } from '../utils';
import AssignAdvisorModal from './AssignAdvisorModal';
import { bachelorSummary } from '../bachelorSummary';
import StudentActivityHistory from '../../m01-auth/components/StudentActivityHistory';
import '../advising-student.css';

/**
 * MODULE 5 (req 53): one advising student's details for an Advisor (/advising-students/:id). Its own layout; the
 * coordinator's Student details (Module 4's StudentDetailsView) is not used here and stays as it is.
 * The SAME page for the Advisor (req 53) and the Coordinator (req 9 for an advising student). The Coordinator also
 * gets Assign / Reassign advisor (req 14), can continue the schedule of any student (reqs 62, 71-82), and sees the
 * student's processing history (req 123).
 *   header  "Advising students ›" · name · status · On probation · "Updated …" · (Reassign advisor) · Academic history
 *   card    the schedule box (blocking step or where the schedule is, the student's steps, ONE Continue button with the
 *           same rule as the Advising students list), "Student" (the email is a link; Preferences, req 58, in a pop-up)
 *           and "Academic standing" lists, the week
 * Same data as before: the student + advisor history (req 53), eligibility (Module 10, req 59), the schedule (req 31),
 * the draft (only the student's own advisor may read it), the preferences (req 58).
 */

const firstName = (s) => s.fullName?.split(' ')[0] ?? 'The student';

/** The schedule box's text: label, the line in bold, one sentence. */
function scheduleTextOf(student, { hasSchedule, mine, canEdit = false }) {
  const step = student.workflow?.blockingStep;
  const name = firstName(student);
  // who has to act, from the VIEWER's point of view: "you" only for the student's own advisor
  const advisor = student.advisor?.fullName;
  const who = mine ? 'you' : advisor ?? 'an advisor';
  const Who = who.charAt(0).toUpperCase() + who.slice(1);
  if (!step) {
    if (student.workflow?.status === 'Processed') return { label: 'Schedule', line: 'Schedule processed', explain: `${name}'s schedule is final for this term.` };
    if (!hasSchedule) {
      if (!advisor) return { label: 'Schedule', line: 'No schedule yet', explain: `The coordinator assigns ${name} an advisor first; then the advisor starts the draft.` };
      return { label: 'Schedule', line: 'No schedule yet', explain: mine ? `Start the draft to choose ${name}'s courses.` : `${advisor} hasn't started ${name}'s draft yet.` };
    }
    return { label: 'Schedule', line: student.workflow?.status ?? 'In progress', explain: '' };
  }
  let explain = '';
  if (/slot[- ]change request/i.test(step)) explain = `${name}'s schedule stays on hold until ${who} ${mine ? 'accept or reject' : 'accepts or rejects'} the request.`;
  else if (/mark (the schedule|it) ready/i.test(step)) explain = `${name} can't review the schedule until ${who} ${mine ? 'mark' : 'marks'} it ready.`;
  else if (/choose the courses/i.test(step)) explain = mine ? `Choose ${name}'s courses to start the draft.` : `${Who} still has to choose ${name}'s courses.`;
  else if (/choose the groups/i.test(step)) explain = mine ? 'Choose a group for every course so the draft can be marked ready.' : `${Who} still has to choose the groups.`;
  else if (/^advisor must fix/i.test(step)) explain = mine ? 'Fix the issues listed on the review step so the draft can be marked ready.' : `${Who} still has to fix the draft's issues.`;
  else if (/finish the draft|choose/i.test(step)) explain = mine ? 'Choose the remaining courses and groups so the draft can be marked ready.' : `${Who} still has to choose the remaining courses and groups.`;
  else if (/create the draft/i.test(step)) explain = `${name} has no schedule until ${who} ${mine ? 'create' : 'creates'} the draft.`;
  else if (/^student /i.test(step)) explain = `${name} is checking the schedule and may ask for slot changes.`;
  else if (/^coordinator must assign an advisor/i.test(step)) explain = `No one can build ${name}'s schedule until the coordinator assigns an advisor.`;
  else if (/^coordinator /i.test(step)) explain = 'The coordinator has to do this before anyone else can continue.';
  // The stored step "Student is reviewing the schedule" is a wait, not a blocker: say who it waits on (the saved text comes from the
  // workflow, written by the backend; only this banner's wording is mapped here)
  if (/^student is reviewing/i.test(step)) {
    return {
      label: 'Waiting on the student',
      line: 'Waiting for the student to review the schedule',
      explain: canEdit ? 'You can process this schedule once the student has reviewed it, or ask for changes if they request a slot change.' : explain,
    };
  }
  // "Advisor must choose the courses" is this viewer's next thing to do: "Next: choose the courses" (the other steps stay as they are)
  const own = /^advisor must (.+)/i.exec(step);
  if (own) return { label: 'Next step', line: `Next: ${own[1].charAt(0).toLowerCase()}${own[1].slice(1)}`, explain };
  return { label: 'Blocking step', line: step, explain };
}

/** "Assign groups" reads "Choose groups" here (the box is about the next thing to do). */
const BOX_LABEL = { 'Assign groups': 'Choose groups' };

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
  const { user } = useAuth();
  return (
    <Modal open={open} onClose={onClose} icon="clock" title="Advisor History" width={720}>
      <DataTable
        caption="Advisor history"
        rows={history}
        columns={[
          { key: 'createdAt', header: 'Date', render: (h) => formatDate(h.createdAt) },
          { key: 'action', header: 'Action', render: (h) => ASSIGNMENT_ACTION_LABELS[h.action] ?? h.action },
          { key: 'advisor', header: 'Advisor', render: (h) => h.advisor?.fullName ?? '—' },
          { key: 'reason', header: 'Reason', render: (h) => h.reason ?? '—' },
          { key: 'performedBy', header: 'By', render: (h) => (String(h.performedBy?._id) === String(user?._id) ? 'You' : h.performedBy?.fullName ?? '—') },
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
  const fromAllStudents = Boolean(useSavedParent('/students')) && user?.role === 'coordinator';
  // Opened from a request or another page (Slot changes, Removals, Extra hours, ...): "<- that page" leads back to the
  // request you were on (its URL keeps ?open=)
  const came = useCameFrom();
  const cameFromPage = came?.to && !/^\/(students|advising-students)(\/|\?|$)/.test(came.to) ? came : null;
  const [data, setData] = useState(null);
  const [error, setError] = useState(null); // { message, notFound }
  const [eligibility, setEligibility] = useState(null);
  const [schedule, setSchedule] = useState(undefined); // undefined = loading, null = none
  const [scheduleError, setScheduleError] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false); // Coordinator: the schedule processing history pop-up (req 123)
  const [draftRaw, setDraftRaw] = useState(undefined); // the draft-schedule response, asked for at once; only the own advisor's is used (null = not readable)
  const [prefs, setPrefs] = useState(undefined); // req 58: { preferences } (null when none submitted)
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [assigning, setAssigning] = useState(false); // Coordinator: the assign / reassign advisor pop-up (req 14)
  const [starting, setStarting] = useState(false);
  const navigate = useNavigate();
  const toast = useToast();

  const load = useCallback(() => {
    setError(null);
    setData(null);
    fetchAdvisingStudent(id)
      .then(setData)
      .catch((err) => setError({ message: errorMessage(err), notFound: err?.response?.status === 404 }));
  }, [id]);
  useEffect(() => load(), [load]);

  const student = data?.student;
  // The student's id is in the URL, so these four requests start at once, in parallel with the student itself (they used to
  // wait for it). Each ignores its answer when the page was left or the student changed (also under StrictMode's double effect).
  const sid = id;
  // Req 59 (Module 10): allowance + bachelor eligibility; if it fails, those two rows show "—"
  useEffect(() => {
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

  // The draft decides the steps and the Continue button. Only the student's own advisor may read it (403 otherwise).
  const mineId = student && (student.advisor?._id === user?._id || (user?.role === 'coordinator' && student.advisor)) ? student._id : null;
  useEffect(() => {
    let alive = true;
    setDraftRaw(undefined);
    fetchDraftSchedule(id)
      .then((d) => alive && setDraftRaw(d))
      .catch(() => alive && setDraftRaw(null)); // a 403 for someone else's student: not readable
    return () => {
      alive = false;
    };
  }, [id]);
  // once the student is known: the draft counts only when this viewer may read it (as before); until then it is "still loading"
  const draft = student ? (mineId ? draftRaw : null) : undefined;
  // Req 58: the student's scheduling preferences (read-only)
  useEffect(() => {
    let alive = true;
    setPrefs(undefined);
    fetchStudentPreferences(sid)
      .then((d) => alive && setPrefs(d))
      .catch(() => alive && setPrefs(null));
    return () => {
      alive = false;
    };
  }, [sid]);

  // Level 1: back to the list it was opened from: "All students" (the Coordinator's row click there), "Students" (the
  // Administrator, who opens an advising student from /students), else "Advising students"
  const back = user?.role === 'admin' ? (
    <BackLink to="/students" label="Students" />
  ) : cameFromPage ? (
    <BackLink to={cameFromPage.to.split('?')[0]} label={cameFromPage.label} />
  ) : fromAllStudents ? (
    <BackLink to="/students" label="All students" />
  ) : (
    <BackLink to="/advising-students" label="Advising students" />
  );

  if (error) {
    return (
      <div className="m05-sd">
        {back}
        <PageHeader title={error.notFound ? 'Student Not Found' : 'Advising Student'} />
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
  const isCoordinator = user?.role === 'coordinator';
  // The Administrator sees this same page, read-only: no schedule actions, the steps are not links, and the
  // Academic history / Graduation plan pages (advisor and coordinator only) are not linked
  const isAdmin = user?.role === 'admin';
  const mine = Boolean(student.advisor?._id) && student.advisor._id === user?._id;
  const canEdit = mine || (isCoordinator && Boolean(student.advisor)); // who may work on the schedule
  const draftLink = canEdit ? `/advising-scheduling/${student._id}/courses` : null;

  // ---- the schedule box: where the schedule is + ONE Continue button (the Advising students list's rule)
  const ds = draft?.schedule ?? null;
  const dEntries = ds?.entries ?? [];
  const missingCourses = new Set((draft?.issues ?? []).filter((i) => i.type === 'missing_slot').map((i) => i.courseCode));
  const draftProgress = ds ? { courseCount: dEntries.length, completeCourses: dEntries.length - missingCourses.size } : null;
  const next = continueAction({
    student,
    schedule: ds ? { status: ds.status, courseCount: dEntries.length } : draft === null && mine ? null : ds,
    draft: draftProgress,
    userId: user?._id,
    role: user?.role,
  });
  const box = scheduleTextOf(student, { hasSchedule: Boolean(ds) || (wf.status && wf.status !== 'Not Started'), mine, canEdit });
  const advisorsTurn = canEdit && (!ds || /^(advisor|coordinator) must/i.test(wf.blockingStep ?? '')) && ds?.status !== 'processed';
  let boxButton = null;
  if (!student.advisor && isCoordinator) {
    // req 14: the Coordinator assigns the advisor right here
    boxButton = (
      <Button variant="primary" icon="userPlus" onClick={() => setAssigning(true)}>
        Assign advisor
      </Button>
    );
  } else if (canEdit && draft === undefined) {
    // the draft is still coming: the button's place is kept (same size) so nothing pops in or moves
    boxButton = (
      <Button variant="secondary" disabled aria-busy="true">
        Continue
      </Button>
    );
  } else if (canEdit && draft !== undefined) {
    if (next.create) {
      boxButton = (
        <Button
          variant="primary"
          loading={starting}
          onClick={async () => {
            setStarting(true);
            try {
              await createDraftSchedule(student._id);
              invalidateAdvisingData();
              navigate(next.to);
            } catch (err) {
              toast(errorMessage(err), { tone: 'danger' });
              setStarting(false);
            }
          }}
        >
          Start schedule
        </Button>
      );
    } else if (ds?.status === 'processed') {
      boxButton = (
        <Button variant="secondary" as={Link} to={next.to}>
          View schedule
        </Button>
      );
    } else if (advisorsTurn) {
      boxButton = (
        <Button variant="primary" as={Link} to={next.to}>
          {BOX_LABEL[next.label] ?? next.label}
        </Button>
      );
    } else {
      boxButton = (
        <Button variant="secondary" as={Link} to={next.to}>
          Open schedule
        </Button>
      );
    }
  }
  const prefCount = prefs?.preferences ? rankedKinds(prefs.preferences).length : 0;
  // An advisor who can't edit this schedule (an unassigned student, or another advisor's): view only, so no steps and
  // no button, just one line saying who can
  const viewOnly = user?.role === 'advisor' && !mine;
  // ONE sentence for a view-only viewer (it replaces the usual explanation under the blocking step)
  const viewOnlyLine = !viewOnly
    ? null
    : student.advisor
      ? `${student.advisor.fullName} is ${firstName(student)}'s advisor, so only they or a coordinator can work on this schedule.`
      : `No one can work on ${firstName(student)}'s schedule until the coordinator assigns an advisor.`;

  // the current advisor's latest assignment, from the history (req 14)
  const history = data.advisorHistory ?? [];
  const sorted = [...history].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const current = student.advisor ? sorted.find((h) => h.advisor?._id === student.advisor._id && h.action !== 'unassigned') : null;

  const sessions = schedule ? toWeekSessions(schedule) : [];

  const bachelor =
    eligibility?.bachelorEligible == null
      ? null
      : eligibility.bachelorEligible
        ? { value: 'Eligible', tone: 'success', rest: /^Eligible \((.+)\)$/.exec(eligibility.bachelorEligibility ?? '')?.[1] }
        : (() => {
            // req 59, not eligible: one short line, "Not yet · N courses left from semesters 1–6" (bachelorSummary.js)
            const summary = bachelorSummary(eligibility.bachelorReasons ?? []);
            if (summary.undeclared) return { value: 'Not yet', rest: 'Major not declared' };
            const n = summary.semester.length;
            return { value: 'Not yet', rest: n ? `${n} course${n === 1 ? '' : 's'} left from semesters 1–6` : null };
          })();
  const reduced = eligibility?.onProbation && eligibility?.standardAllowance != null && eligibility.standardAllowance !== eligibility.creditAllowance;

  return (
    <div className="m05-sd">
      {back}
      <PageHeader
        className="m05-sd-head"
        title={student.fullName}
        subtitle={
          <div className="m05-sd-subrow">
          <span className="m05-sd-status">
            {wf.status && <StatusBadge status={wf.status} />}
            {onProbation && <span className="m05-sd-pill">On probation</span>}
            {wf.updatedAt && <span className="m05-sd-muted">{`Updated ${formatDate(wf.updatedAt)}`}</span>}
          </span>
            <span className="m05-sd-btns">
            {isCoordinator && student.advisor && (
              <Button icon="swap" onClick={() => setAssigning(true)}>
                Reassign advisor
              </Button>
            )}
{!isAdmin && (
              <>
            <Button
              icon="grad"
              as={Link}
              to={/* its BackLink returns here, for both roles */ `/advising-students/${student._id}/academic-history`}
            >
              Academic history
            </Button>
            {/* an advisor sees it only for their OWN student (viewOnly = another advisor's or an unassigned student) */}
            {!viewOnly && (
              <Button icon="flag" as={Link} to={`/advising-students/${student._id}/graduation-plan`}>
                Graduation plan &amp; exit exam
              </Button>
            )}
              </>
            )}
            </span>
          </div>
        }
      />

      <section className="m05-sd-card">
        <div className={`m05-sd-block${advisorsTurn && !viewOnly ? '' : ' is-neutral'}`}>
          <div className="m05-sd-block__text">
            <span className="m05-sd-block__label">{box.label}</span>
            <strong className="m05-sd-block__step">{box.line}</strong>
            {viewOnlyLine ? (
              <span className="m05-sd-muted">{viewOnlyLine}</span>
            ) : (
              box.explain && <span className="m05-sd-muted">{box.explain}</span>
            )}
            {!viewOnly && (
              <StudentScheduleSteps
                compact
                student={{ _id: student._id, fullName: student.fullName }}
                here={-1}
                scheduleStatus={ds?.status ?? (wf.status === 'Processed' ? 'processed' : wf.status && wf.status !== 'Not Started' ? 'ready_for_review' : null)}
                courseCount={ds ? dEntries.length : wf.status && wf.status !== 'Not Started' ? 1 : 0}
                groupsComplete={ds ? missingCourses.size === 0 : true}
                readOnly={isAdmin}
              />
            )}
          </div>
          {!viewOnly && boxButton}
        </div>

        <div className="m05-sd-lists">
          <section aria-labelledby="m05-sd-student">
            <h2 id="m05-sd-student" className="m05-sd-h2">
              Student
            </h2>
            <dl className="m05-sd-dl">
              <Row label="Student ID" value={<span className="ot-mono">{student.studentId}</span>} />
              <Row
                label="Email"
                value={
                  <a href={`mailto:${student.email}`} className="m05-sd-mail" title={student.email}>
                    <Icon name="mail" size={14} />
                    {student.email}
                  </a>
                }
              />
              <Row label="Program" value={[student.faculty, majorLabel(student.major), `semester ${student.currentSemester}`].filter(Boolean).join(' · ')} />
              <Row label="Study group" value={student.studyGroup || '—'} />
              <Row label="Advising reason" value={(student.advisingReasons ?? []).map(reasonLabel).join(', ') || '—'} />
              <Row
                label="Preferences"
                value={prefs === undefined ? '…' : prefCount ? `${prefCount} submitted` : 'None submitted'}
                tone={prefCount ? null : 'muted'}
                rest={prefCount && prefs.preferences.updatedAt ? formatDate(prefs.preferences.updatedAt) : null}
              >
                {prefCount > 0 && (
                  <span className="m05-sd-row__sub">
                    <button type="button" className="m05-sd-link" onClick={() => setPrefsOpen(true)}>
                      View
                    </button>
                  </span>
                )}
              </Row>
              <Row label="Advisor" value={student.advisor ? `${student.advisor.fullName}${mine ? ' (you)' : ''}` : 'Unassigned'} tone={student.advisor ? null : 'warning'}>
                {(current || history.length > 1) && (
                  <span className="m05-sd-row__sub">
                    {current && `Since ${formatDate(current.createdAt)}${current.performedBy?.fullName ? ` · assigned by ${String(current.performedBy._id) === String(user?._id) ? 'you' : current.performedBy.fullName}` : ''}`}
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
            <div className="m05-sd-week__meta">
              {(isCoordinator || isAdmin) && (
                <Button size="sm" variant="secondary" icon="clock" onClick={() => setActivityOpen(true)}>
                  History
                </Button>
              )}
              {sessions.length > 0 && schedule.term?.name && <span className="m05-sd-muted">{schedule.term.name}</span>}
            </div>
          </div>
          {scheduleError && <Alert tone="danger" title="Could not load the schedule">{scheduleError}</Alert>}
          {!scheduleError && schedule === undefined && <span className="m05-sd-skel" style={{ width: '100%', height: 300, borderRadius: 16 }} />}
          {!scheduleError && schedule !== undefined && sessions.length === 0 && (
            <EmptyState
              icon="calendar"
              title="No schedule yet"
              description={draftLink ? `Build ${firstName(student)}'s draft schedule to start.` : "This student's advisor hasn't built the schedule yet."}
            />
          )}
          {!scheduleError && sessions.length > 0 && (
            <div className="m05-sd-grid">
              <WeekGrid sessions={sessions} showRooms />
            </div>
          )}
        </section>
      </section>

      <PreferencesModal open={prefsOpen} onClose={() => setPrefsOpen(false)} name={student.fullName} preferences={prefs?.preferences ?? null} />

      {/* Req 123: this student's processing and reopening history (Coordinator, and the Administrator as before) */}
      {(isCoordinator || isAdmin) && (
        <Modal
          open={activityOpen}
          onClose={() => setActivityOpen(false)}
          icon="clock"
          title="Processing History"
          description={`Every time ${firstName(student)}'s schedule was processed or reopened, by whom and why`}
          width={620}
        >
          <StudentActivityHistory studentId={student._id} compact />
        </Modal>
      )}

      <AdvisorHistoryModal open={historyOpen} onClose={() => setHistoryOpen(false)} history={sorted} />
      {isCoordinator && (
        <AssignAdvisorModal
          student={student}
          open={assigning}
          onClose={() => setAssigning(false)}
          onDone={() => {
            setAssigning(false);
            load(); // the advisor, the box and the history follow
          }}
        />
      )}
    </div>
  );
}
