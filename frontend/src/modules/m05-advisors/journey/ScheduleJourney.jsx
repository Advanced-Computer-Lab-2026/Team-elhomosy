import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Alert, BackLink, Button, ConfirmDialog, PageHeader, StatusBadge, useToast } from '../../../components/ui';
import PreferencesModal from '../components/PreferencesModal';
import { rankedKinds } from '../../m08-templates/preferences';
import { useAuth } from '../../../context/AuthContext';
import { errorMessage } from '../../../api/client';
import { fetchDraftSchedule } from '../../m06-catalogue/draftScheduleApi';
import StudentScheduleSteps, { STEP_PATHS, scheduleStepLinks } from '../../m09-schedules/components/StudentScheduleSteps';
import ChooseCoursesStep from '../../m06-catalogue/components/ChooseCoursesStep';
import AssignGroupsStep from '../../m07-offerings/components/AssignGroupsStep';
import ReviewStep from '../../m09-schedules/components/ReviewStep';
import { deadlineLineText, invalidateAdvisingData, useAdvisingState } from './queue';
import { fetchMandatoryCandidates } from '../../m10-academic/api';
import { fetchExtraHoursOptions } from '../../m08-templates/api';
import { CoordinatorEditContext, EditGuardContext, JourneyFooter, StepLocked, StudentNameLink } from './JourneyParts';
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


/**
 * Standalone (old route) or embedded in Advising scheduling (embedded: no BackLink / page header, a compact student
 * header instead). studentId / step: from the props when embedded, else from the URL.
 * onChanged: called after anything that can move the student in the work queue (a step's change, Save draft,
 * Mark ready, Process). headerActions: extra buttons for the compact header (e.g. the Coordinator's Assign advisor).
 */
export default function ScheduleJourney({ studentId, step: stepProp, embedded = false, onChanged, headerActions = null } = {}) {
  const params = useParams();
  const id = studentId ?? params.id;
  const step = stepProp ?? params.step;
  const { user } = useAuth();
  const isCoordinator = user?.role === 'coordinator';
  const here = STEP_PATHS.indexOf(step);

  const advising = useAdvisingState(); // the advising deadline (a slim line for an unfinished schedule)
  const [data, setData] = useState(null); // the draft-schedule response (student, term, schedule, issues, credit ...)
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const toast = useToast();
  // the view-only redirect runs once per student, even when React StrictMode runs the load effect twice
  const redirectedFor = useRef(null);

  const load = useCallback(
    () =>
      fetchDraftSchedule(id)
        .then((d) => {
          setData(d);
          setError('');
        })
        .catch((err) => {
          // an advisor who can't edit this schedule (an unassigned student, or another advisor's): back to the
          // student's page, view only (no "not allowed" page). replace: Back doesn't return to this blocked URL.
          if (err?.response?.status === 403 && user?.role === 'advisor') {
            if (redirectedFor.current === id) return;
            redirectedFor.current = id;
            toast('You can view this student but not edit their schedule.', { tone: 'info', icon: 'info', id: 'schedule-view-only' });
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
  // a step's change (it reloads, or sets the new draft) also refreshes the work queue around an embedded journey
  const onChangedRef = useRef(onChanged);
  onChangedRef.current = onChanged;
  // a change (a step reloads, or sets the new draft) drops the shared work-queue lists, so the queue around it refetches fresh ones
  const reload = useCallback(
    () =>
      load().then(() => {
        invalidateAdvisingData();
        onChangedRef.current?.();
      }),
    [load]
  );
  const setDataAndNotify = useCallback((d) => {
    setData(d);
    invalidateAdvisingData();
    onChangedRef.current?.();
  }, []);

  // The requests Choose courses needs that do NOT depend on the draft start now, together with the draft itself, instead of after it
  // returns (the step used to start them on mount, i.e. after the draft). The step takes these first answers once, then fetches itself.
  const prefetch = useRef(null);
  useEffect(() => {
    if (here !== 0 || prefetch.current?.id === id) return; // only Choose courses (step 1) uses them
    prefetch.current = {
      id,
      mandatory: fetchMandatoryCandidates(id).then((d) => ({ d }), () => ({ d: null })),
      options: isCoordinator ? null : fetchExtraHoursOptions(id).then((d) => ({ d }), () => ({ d: null })),
    };
  }, [id, isCoordinator, here]);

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

  // a coordinator viewing an advisor's draft: the last part of the meta line under the name (never for the advisor's own)
  const draftOf = isCoordinator && advisorName ? [`${advisorName}'s draft`] : [];

  // Req 58: the student's preferences, read-only, in a pop-up from the header
  const [prefsOpen, setPrefsOpen] = useState(false);
  // ?preferences=1 (a student page's "Preferences" button): open them once, then drop the flag from the URL
  const [query, setQuery] = useSearchParams();
  useEffect(() => {
    if (query.get('preferences') !== '1') return;
    setPrefsOpen(true);
    setQuery((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('preferences');
      return next;
    }, { replace: true });
  }, [query, setQuery]);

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

  if (here === -1) return <Navigate replace to={`/advising-scheduling/${id}/courses`} />;

  const back = embedded ? null : <BackLink to="/advising-students" label="Advising students" />;
  const rootClass = embedded ? 'm05-jr m05-jr--embedded' : 'm05-jr';

  if (error && !data) {
    return (
      <div className={rootClass}>
        {back}
        {!embedded && <PageHeader title="Schedule" />}
        <Alert tone="danger" title="Could not open this schedule">
          {error}{' '}
          <Button size="sm" variant="secondary" onClick={load}>
            Try again
          </Button>{' '}
          <Button size="sm" variant="ghost" as={Link} to={`/advising-students/${id}`}>
            Student profile
          </Button>
        </Alert>
      </div>
    );
  }
  if (!data) {
    return (
      <div className={rootClass} role="status" aria-label="Loading">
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
  const deadlineLine = deadlineLineText(advising);
  const profile = `/advising-students/${id}`;
  // embedded: Save draft stays here (the queue refreshes) instead of going to the student's page
  const onSaved = embedded ? () => reload() : undefined;
  const stepProps = { data, setData: setDataAndNotify, reload, studentId: id, isCoordinator, links, onSaved, prefetch };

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
    <div className={rootClass}>
      {back}
      {embedded ? (
        // Advising scheduling: a compact header for the selected student (the page header is the workspace's)
        <header className="m05-jr-ehead">
          <div className="m05-jr-ehead__who">
            <div className="m05-jr-ehead__title">
              {/* the name is the way to the student's profile */}
              <h2>
                <StudentNameLink to={profile} name={student.fullName} />
              </h2>
              {s.workflow?.status && <StatusBadge status={s.workflow.status} />}
              {s.academicStanding === 'probation' && <span className="m05-jr-ehead__pill">On probation</span>}
            </div>
            <p className="m05-jr-ehead__meta">
              {/* the ID is in the queue and on the profile; the hours are on step 1's credit line */}
              {[s.major === 'UNDECLARED' ? 'Undeclared' : s.major, `semester ${s.currentSemester}`, ...draftOf].join(' · ')}
            </p>
          </div>
          <div className="m05-jr-ehead__actions">
            {headerActions}
            <Button variant="secondary" icon="sliders" onClick={() => setPrefsOpen(true)}>
              Preferences
            </Button>
          </div>
        </header>
      ) : (
      <PageHeader
        className="m05-jr-head"
        // "draft schedule" while it is still a draft (or not started); once it is ready / processed, "schedule"
        title={`${student.fullName}'s ${!schedule || schedule.status === 'draft' ? 'Draft Schedule' : 'Schedule'}`}
        subtitle={<span className="m05-jr-sub">{[s.major === 'UNDECLARED' ? 'Undeclared' : s.major, `semester ${s.currentSemester}`, term?.name, ...draftOf].filter(Boolean).join(' · ')}</span>}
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
      )}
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
      {deadlineLine && schedule?.status !== 'processed' && (
        <p className="m05-jr-deadline" role="status">
          {deadlineLine}
        </p>
      )}
      <CoordinatorEditContext.Provider value={Boolean(isCoordinator && advisorName)}>{content}</CoordinatorEditContext.Provider>
      </EditGuardContext.Provider>

      <PreferencesModal open={prefsOpen} onClose={() => setPrefsOpen(false)} name={student.fullName} preferences={data.preferences ?? null} />

      <ConfirmDialog
        open={askEdit}
        onClose={() => {
          setAskEdit(false);
          pending.current = null;
        }}
        onConfirm={confirmEdit}
        title={`Edit ${advisorName ?? 'the advisor'}'s Draft?`}
        confirmLabel="Edit draft"
        tone="info"
      >
        The advisor will see that you changed it.
      </ConfirmDialog>
    </div>
  );
}
