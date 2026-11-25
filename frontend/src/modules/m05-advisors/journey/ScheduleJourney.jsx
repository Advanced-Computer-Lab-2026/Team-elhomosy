import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { Alert, Button, ConfirmDialog, Icon, Modal, PageHeader, useToast } from '../../../components/ui';
import PreferencesView from '../../m08-templates/components/PreferencesView';
import { rankedKinds } from '../../m08-templates/preferences';
import { useAuth } from '../../../context/AuthContext';
import { errorMessage } from '../../../api/client';
import { fetchDraftSchedule } from '../../m06-catalogue/draftScheduleApi';
import StudentScheduleSteps, { STEP_PATHS, scheduleStepLinks } from '../../m09-schedules/components/StudentScheduleSteps';
import ChooseCoursesStep from '../../m06-catalogue/components/ChooseCoursesStep';
import AssignGroupsStep from '../../m07-offerings/components/AssignGroupsStep';
import ReviewStep from '../../m09-schedules/components/ReviewStep';
import { EditGuardContext, JourneyFooter, StepLocked } from './JourneyParts';
import { fetchAdvisingStudent } from '../api';
import './journey.css';

/**
 * One advising student's schedule as ONE guided journey (Advisors and the Coordinator):
 *   /advising-students/:id/schedule/courses   1 Choose courses    (Module 6, reqs 62-63, 70-74)
 *   /advising-students/:id/schedule/groups    2 Assign groups     (Module 7, reqs 75-78)
 *   /advising-students/:id/schedule/review    3 Review & process  (Module 9, reqs 79-82)
 * The same layout on each step: "← Advising students", "<Name>'s schedule" + status + "ID · major · semester · term"
 * + Student profile, the stepper, then the step's card and its sticky footer (JourneyFooter: Back + the step action).
 * The draft (GET draft-schedule) is loaded once here and shared by the steps; a step reloads it after a change.
 */


export default function ScheduleJourney() {
  const { id, step } = useParams();
  const { user } = useAuth();
  const isCoordinator = user?.role === 'coordinator';
  const here = STEP_PATHS.indexOf(step);

  const [data, setData] = useState(null); // the draft-schedule response (student, term, schedule, issues, credit ...)
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const toast = useToast();

  const load = useCallback(
    () =>
      fetchDraftSchedule(id)
        .then((d) => {
          setData(d);
          setError('');
        })
        .catch((err) => {
          // another advisor's student: back to their page, view only (no "not allowed" page)
          if (err?.response?.status === 403 && user?.role === 'advisor') {
            toast('You can view this student but not edit their schedule.', { tone: 'info', icon: 'info' });
            navigate(`/advising-students/${id}`, { replace: true });
            return;
          }
          setError(errorMessage(err));
        }),
    [id, user?.role, toast, navigate]
  );
  useEffect(() => {
    setData(null);
    load();
  }, [load]);

  // Coordinator: whose draft this is (the draft API has only the advisor's id), for the info line and the guard
  const [advisorName, setAdvisorName] = useState(null);
  useEffect(() => {
    if (!isCoordinator) return undefined;
    let alive = true;
    fetchAdvisingStudent(id)
      .then(({ student }) => alive && setAdvisorName(student?.advisor?.fullName ?? null))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [id, isCoordinator]);

  // Req 58: the student's preferences, read-only, in a pop-up from the header
  const [prefsOpen, setPrefsOpen] = useState(false);

  // Ask once per session (and student) before the coordinator's first change to an advisor's draft
  const [askEdit, setAskEdit] = useState(false);
  const pending = useRef(null);
  const storageKey = `m05-coordinator-edit:${id}`;
  const guard = useMemo(() => {
    if (!isCoordinator || !advisorName) return (fn) => fn();
    return (fn) => {
      let ok = false;
      try {
        ok = window.sessionStorage.getItem(storageKey) === '1';
      } catch {
        ok = false;
      }
      if (ok) return fn();
      pending.current = fn;
      setAskEdit(true);
      return undefined;
    };
  }, [isCoordinator, advisorName, storageKey]);
  const confirmEdit = () => {
    try {
      window.sessionStorage.setItem(storageKey, '1');
    } catch {
      // private mode: it asks again next time
    }
    setAskEdit(false);
    const fn = pending.current;
    pending.current = null;
    fn?.();
  };

  if (here === -1) return <Navigate replace to={`/advising-students/${id}/schedule/courses`} />;

  const back = (
    <Link to="/advising-students" className="m05-jr-back">
      ← Advising students
    </Link>
  );

  if (error && !data) {
    return (
      <div className="m05-jr">
        {back}
        <PageHeader title="Schedule" />
        <Alert tone="danger" title="Could not open this schedule">
          {error}{' '}
          <Button size="sm" variant="secondary" onClick={load}>
            Try again
          </Button>{' '}
          <Button size="sm" variant="ghost" as={Link} to={isCoordinator ? `/students/${id}` : `/advising-students/${id}`}>
            Student profile
          </Button>
        </Alert>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="m05-jr" role="status" aria-label="Loading">
        {back}
        <span className="m05-jr-skel" style={{ width: 320, height: 30 }} />
        <span className="m05-jr-skel" style={{ width: 380, height: 16 }} />
        <span className="m05-jr-skel" style={{ width: 440, height: 30 }} />
        <span className="m05-jr-skel" style={{ width: '100%', height: 420, borderRadius: 16 }} />
      </div>
    );
  }

  const { student, term, schedule } = data;
  const s = student.student ?? {};
  const entries = schedule?.entries ?? [];
  const groupsComplete = Boolean(schedule) && entries.length > 0 && !(data.issues ?? []).some((i) => i.type === 'missing_slot');
  const links = scheduleStepLinks({ studentId: id });
  const profile = `/advising-students/${id}`;
  const stepProps = { data, setData, reload: load, studentId: id, isCoordinator, links };

  let content;
  if (here === 0) content = <ChooseCoursesStep {...stepProps} />;
  else if (!schedule || entries.length === 0) {
    content = (
      <>
        <StepLocked
          title={schedule ? 'This draft has no courses yet.' : 'This student has no draft yet.'}
          text={here === 1 ? 'Groups are chosen once the draft has courses.' : 'The schedule can be reviewed once it has courses and groups.'}
          to={links[0]}
          label="Go to Choose courses"
        />
        <JourneyFooter back={links[here - 1]} />
      </>
    );
  } else if (here === 1) content = <AssignGroupsStep {...stepProps} scheduleId={schedule._id} />;
  else content = <ReviewStep {...stepProps} scheduleId={schedule._id} />;

  return (
    <div className="m05-jr">
      {back}
      <PageHeader
        className="m05-jr-head"
        // "draft schedule" while it is still a draft (or not started); once it is ready / processed, "schedule"
        title={`${student.fullName}'s ${!schedule || schedule.status === 'draft' ? 'draft schedule' : 'schedule'}`}
        subtitle={<span className="m05-jr-sub">{[s.major === 'UNDECLARED' ? 'Undeclared' : s.major, `semester ${s.currentSemester}`, term?.name].filter(Boolean).join(' · ')}</span>}
        actions={
          <>
            <Button variant="secondary" icon="sliders" onClick={() => setPrefsOpen(true)}>
              {data.preferences && rankedKinds(data.preferences).length ? `Student preferences · ${rankedKinds(data.preferences).length}` : 'Student preferences'}
            </Button>
            <Button variant="secondary" icon="user" as={Link} to={profile}>
              Student profile
            </Button>
          </>
        }
      />
      <EditGuardContext.Provider value={guard}>
      <StudentScheduleSteps
        compact
        student={{ _id: id, fullName: student.fullName }}
        here={here}
        scheduleStatus={schedule?.status}
        courseCount={entries.length}
        groupsComplete={groupsComplete}
        isCoordinator={isCoordinator}
      />
      {isCoordinator && advisorName && (
        <p className="m05-jr-coord">
          <Icon name="info" size={15} />
          {`${advisorName}'s draft. As coordinator you can edit it; changes are saved under your name.`}
        </p>
      )}
      {content}
      </EditGuardContext.Provider>

      <Modal
        open={prefsOpen}
        onClose={() => setPrefsOpen(false)}
        icon="sliders"
        title={`${student.fullName}'s preferences`}
        description={
          data.preferences?.updatedAt
            ? `Submitted ${new Date(data.preferences.updatedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })} · most important first`
            : undefined
        }
        width={560}
      >
        <PreferencesView preferences={data.preferences ?? null} />
      </Modal>

      <ConfirmDialog
        open={askEdit}
        onClose={() => {
          setAskEdit(false);
          pending.current = null;
        }}
        onConfirm={confirmEdit}
        title={`Edit ${advisorName ?? 'the advisor'}'s draft?`}
        confirmLabel="Edit draft"
        tone="info"
      >
        The advisor will see that you changed it.
      </ConfirmDialog>
    </div>
  );
}
