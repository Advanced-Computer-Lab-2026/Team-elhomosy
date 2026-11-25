import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Alert, Avatar, Button, EmptyState, Icon, IconButton, PageHeader, SearchBar, StatusBadge } from '../../../components/ui';
import useOverlay from '../../../components/ui/useOverlay';
import { useAuth } from '../../../context/AuthContext';
import { errorMessage } from '../../../api/client';
import { buildQueue, fetchAdvisingData } from '../journey/queue';
import ScheduleJourney from '../journey/ScheduleJourney';
import StudentScheduleSteps from '../../m09-schedules/components/StudentScheduleSteps';
import PreferencesModal from '../components/PreferencesModal';
import { fetchStudentPreferences } from '../../m08-templates/api';
import AssignAdvisorModal from '../components/AssignAdvisorModal';
import useAdvisorFilterOptions from '../useAdvisorFilterOptions';
import '../advising-scheduling.css';

/**
 * MODULE 5: Advising scheduling, the viewer's WORK QUEUE + the selected student's schedule journey (reqs 62-82).
 *   /advising-scheduling                      no student chosen: the first to-do student opens
 *   /advising-scheduling/:studentId/:step     the selected student's journey
 * The queue is DOCKED: expanded (260px) by default; "«" collapses it to a 64px RAIL (avatars with a step dot);
 * "☰ n" (or any empty rail space) docks it open again, the content shifting right. The choice is remembered.
 * Under 1024px only, the queue is a slide-over panel opened from a top bar (a pick, ×, Esc or a click outside
 * closes it).
 * Left: the queue in groups (journey/queue.js: Advisor = own students; Coordinator = everyone + an Advisor filter).
 * Right: the existing journey (ScheduleJourney, embedded). After a change (a step, Save draft, Mark ready, Process)
 * the queue reloads, so the student moves to its new group and stays selected. Under 1024px: a top bar opens the
 * same overlay. Advising students stays the directory; this page is only the work.
 */

// the expanded / rail choice, per browser (a convenience: everything works without it)
const LAYOUT_KEY = 'm05-advising-scheduling-queue';
const readLayout = () => {
  try {
    return window.localStorage.getItem(LAYOUT_KEY) === 'rail' ? 'rail' : 'expanded'; // a first visit: expanded
  } catch {
    return 'expanded';
  }
};
const writeLayout = (v) => {
  try {
    window.localStorage.setItem(LAYOUT_KEY, v);
  } catch {
    // private mode / storage blocked: the choice lasts until the page reloads
  }
};

// the rail's status dot per group
const DOT = { advisor: 'danger', courses: 'primary', groups: 'info', review: 'warning', process: 'warning', waiting: 'muted' };

export default function AdvisingSchedulingPage() {
  const { studentId, step } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const isCoordinator = user?.role === 'coordinator';

  const [data, setData] = useState(null); // { students, schedules, drafts }
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [advisor, setAdvisor] = useState(''); // Coordinator: '' = all advisors, 'none' = unassigned, or an id
  const [pinned, setPinned] = useState(readLayout); // 'expanded' | 'rail' (remembered)
  const [overlay, setOverlay] = useState(false); // under 1024px: the queue as a slide-over panel (from the top bar)
  const [assigning, setAssigning] = useState(false);
  const [tip, setTip] = useState(null); // the rail's tooltip: { text, top, left }
  const advisorOptions = useAdvisorFilterOptions({ includeMe: false, selfId: user?._id });

  const refresh = useCallback(
    () =>
      fetchAdvisingData()
        .then((d) => {
          setData(d);
          setError('');
        })
        .catch((err) => setError(errorMessage(err))),
    []
  );
  useEffect(() => {
    refresh();
  }, [refresh]);

  const queue = useMemo(() => (data && user ? buildQueue({ ...data, user, search, advisor }) : null), [data, user, search, advisor]);
  const rows = useMemo(() => queue?.groups.flatMap((g) => g.rows) ?? [], [queue]);
  const selected = rows.find((r) => r.student._id === studentId) ?? null;
  const selectedStudent = selected?.student ?? data?.students.find((s) => s._id === studentId) ?? null;
  // Step 2 (Assign groups) needs the room: the queue collapses to the rail there WITHOUT touching the saved choice;
  // ☰ / « on that step only change it for now. Any other step restores the user's choice.
  const [override, setOverride] = useState(null);
  useEffect(() => setOverride(null), [step, studentId]);
  const layout = override ?? (step === 'groups' ? 'rail' : pinned);

  // No student chosen: open the first one in the first to-do group (replace: the bare URL is not a stop on Back)
  const autoPicked = useRef(false);
  useEffect(() => {
    if (studentId || !queue || autoPicked.current) return;
    const first = queue.groups.find((g) => g.todo)?.rows[0];
    if (first) {
      autoPicked.current = true;
      navigate(first.to, { replace: true });
    }
  }, [studentId, queue, navigate]);

  // the selected student stays in view (expanded list or rail)
  const listRef = useRef(null);
  const railRef = useRef(null);
  useEffect(() => {
    listRef.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
    railRef.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [studentId, queue, layout]);

  const closeOverlay = useCallback(() => setOverlay(false), []);
  const overlayRef = useOverlay(overlay, closeOverlay); // focus trapped inside; Esc closes; focus returns to the opener
  const pick = (row) => {
    setOverlay(false);
    setTip(null);
    if (row.student._id !== studentId) navigate(row.to);
  };
  // dock open / collapse; focus follows to the other button (the one pressed is gone after the swap)
  const focusNext = useRef(null);
  const choose = (v) => {
    if (step === 'groups') setOverride(v); // a temporary choice on step 2 (not remembered)
    else {
      setPinned(v);
      writeLayout(v);
    }
    setOverlay(false);
    setTip(null);
    focusNext.current = v === 'expanded' ? '[aria-label="Collapse student list"]' : '.m05-ws-rail__menu';
  };
  useEffect(() => {
    if (!focusNext.current) return;
    document.querySelector(focusNext.current)?.focus();
    focusNext.current = null;
  }, [layout]);

  /* ------------------------------------------------------------------ the grouped list (expanded and overlay) */
  const queueBody = (where) => (
    <>
      <div className="m05-ws-queue__tools">
        <SearchBar value={search} onSearch={setSearch} placeholder="Search name or ID" label={isCoordinator ? 'Search the queue by student name or ID' : 'Search my students by name or ID'} shortcut={false} />
        {isCoordinator && (
          // one compact pill under the search: "Advisor: All ▾"
          <label className="m05-ws-advsel">
            <span>Advisor:</span>
            <select value={advisor} onChange={(e) => setAdvisor(e.target.value)} aria-label="Advisor">
              <option value="">All</option>
              {advisorOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            <Icon name="chevDown" size={14} />
          </label>
        )}
      </div>
      <div className="m05-ws-queue__list" ref={where === 'side' ? listRef : undefined}>
        {!queue && !error && (
          <div className="m05-ws-skel" role="status" aria-label="Loading">
            {Array.from({ length: 7 }, (_, i) => (
              <span key={i} />
            ))}
          </div>
        )}
        {error && (
          <Alert tone="danger" title="Could not load the queue">
            {error}{' '}
            <Button size="sm" variant="secondary" onClick={refresh}>
              Try again
            </Button>
          </Alert>
        )}
        {queue && queue.groups.length === 0 && <p className="m05-ws-none">{search || advisor ? 'No students match.' : 'No students to schedule.'}</p>}
        {queue?.groups.map((g) => (
          <section key={g.id} className="m05-ws-group" aria-labelledby={`m05-ws-${where}-${g.id}`}>
            <h3 id={`m05-ws-${where}-${g.id}`} className="m05-ws-group__title">
              {g.label} <span>{g.rows.length}</span>
            </h3>
            <ul>
              {g.rows.map((r) => {
                const isSel = r.student._id === studentId;
                return (
                  <li key={r.student._id}>
                    <Link
                      to={r.to}
                      onClick={(e) => {
                        e.preventDefault();
                        pick(r);
                      }}
                      className={`m05-ws-row${isSel ? ' is-selected' : ''}${r.muted ? ' is-muted' : ''}`}
                      aria-current={isSel ? 'true' : undefined}
                    >
                      <span className="m05-ws-row__text">
                        <span className="m05-ws-row__name">{r.student.fullName}</span>
                        <span className="m05-ws-row__meta">{`${r.student.studentId} · ${r.meta}`}</span>
                      </span>
                      <Icon name="chevRight" size={14} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
      {queue && <footer className="m05-ws-queue__foot">{`${queue.todo} to do · ${queue.waiting} waiting`}</footer>}
    </>
  );

  /* ------------------------------------------------------------------ the rail (a student is chosen) */
  const showTip = (e, text) => {
    const r = e.currentTarget.getBoundingClientRect();
    setTip({ text, top: r.top + r.height / 2, left: r.right + 10 });
  };
  const avatar = (r) => {
    const isSel = r.student._id === studentId;
    const text = `${r.student.fullName} · ${r.meta}`;
    return (
      <Link
        key={r.student._id}
        to={r.to}
        onClick={(e) => {
          e.preventDefault();
          pick(r);
        }}
        className={`m05-ws-ava${isSel ? ' is-selected' : ''}${r.muted ? ' is-muted' : ''}`}
        aria-current={isSel ? 'true' : undefined}
        aria-label={text}
        onMouseEnter={(e) => showTip(e, text)}
        onFocus={(e) => showTip(e, text)}
        onMouseLeave={() => setTip(null)}
        onBlur={() => setTip(null)}
      >
        <Avatar name={r.student.fullName} size={36} />
        <span className={`m05-ws-ava__dot is-${DOT[r.group] ?? 'muted'}`} aria-hidden="true" />
      </Link>
    );
  };
  const todoRows = queue?.groups.filter((g) => g.todo).flatMap((g) => g.rows) ?? [];
  const waitingRows = queue?.groups.filter((g) => !g.todo).flatMap((g) => g.rows) ?? [];
  const rail = (
    // a click on the rail's empty space opens the drawer too (the avatars and ☰ handle their own clicks)
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <nav className="m05-ws-rail" aria-label="Students" onClick={(e) => e.target.closest('a, button') || choose('expanded')}>
      <button
        type="button"
        className="m05-ws-rail__menu"
        aria-label={`Show students (${queue?.todo ?? 0})`}
        aria-expanded="false"
        onClick={() => choose('expanded')}
      >
        <span aria-hidden="true">{`☰ ${queue?.todo ?? '…'}`}</span>
      </button>
      <span className="m05-ws-rail__rule" aria-hidden="true" />
      <div className="m05-ws-rail__list" ref={railRef} onScroll={() => setTip(null)}>
        {todoRows.map(avatar)}
        {todoRows.length > 0 && waitingRows.length > 0 && <span className="m05-ws-rail__rule" aria-hidden="true" />}
        {waitingRows.map(avatar)}
      </div>
    </nav>
  );

  /* ------------------------------------------------------------------ the journey (right pane) */
  let main;
  if (!studentId) {
    main =
      queue && !queue.groups.some((g) => g.todo) ? (
        <EmptyState
          icon="checkCircle"
          title="Nothing to schedule right now"
          description={queue.waiting ? 'Every student in your queue is waiting on someone else.' : 'No advising student needs a schedule from you.'}
          action={
            <Link to="/advising-students" className="m05-ws-link">
              Advising students ›
            </Link>
          }
        />
      ) : null;
  } else if (isCoordinator && selectedStudent && !selectedStudent.advisor) {
    // Needs an advisor: the same journey header + all steps locked + ONE compact "next step" box (no tall empty state)
    main = <UnassignedPane student={selectedStudent} onAssign={() => setAssigning(true)} />;
  } else {
    main = <ScheduleJourney key={studentId} studentId={studentId} step={step} embedded onChanged={refresh} />;
  }

  const barLabel = selected ? `${selected.student.fullName} · ${queue.groups.find((g) => g.id === selected.group)?.label}` : 'Choose a student';

  return (
    <div className="m05-ws">
      <PageHeader title="Advising scheduling" />
      <div className={`m05-ws-card is-${layout}`}>
        {/* under 1024px: the queue is this bar, which opens the overlay */}
        <button type="button" className="m05-ws-bar" aria-haspopup="dialog" aria-expanded={overlay} onClick={() => setOverlay(true)}>
          <span>{barLabel}</span>
          <Icon name="chevDown" size={16} />
        </button>

        {layout === 'rail' ? (
          rail
        ) : (
          <aside className="m05-ws-queue" aria-label="Work queue">
            <div className="m05-ws-queue__head">
              <span>Students</span>
              <button type="button" className="m05-ws-qbtn" aria-label="Collapse student list" title="Collapse student list" onClick={() => choose('rail')}>
                «
              </button>
            </div>
            {queueBody('side')}
          </aside>
        )}

        <section className="m05-ws-main" aria-label="Schedule">
          {main}
        </section>

        {overlay && (
          <>
            <div className="m05-ws-scrim" onMouseDown={closeOverlay} aria-hidden="true" />
            <div ref={overlayRef} className="m05-ws-overlay" role="dialog" aria-modal="true" aria-label="Students" tabIndex={-1}>
              <div className="m05-ws-queue__head">
                <span>Students</span>
                <IconButton icon="x" label="Close" onClick={closeOverlay} />
              </div>
              {queueBody('overlay')}
            </div>
          </>
        )}
      </div>

      {tip && (
        <div className="m05-ws-tip" role="tooltip" style={{ top: tip.top, left: tip.left }}>
          {tip.text}
        </div>
      )}

      {isCoordinator && selectedStudent && !selectedStudent.advisor && (
        <AssignAdvisorModal
          student={selectedStudent}
          open={assigning}
          onClose={() => setAssigning(false)}
          onDone={() => {
            setAssigning(false);
            refresh(); // the student moves to Choose courses and stays selected
          }}
        />
      )}
    </div>
  );
}

/**
 * The Coordinator's view of an UNASSIGNED student: the journey's own header (name, status, "Unassigned", the two
 * buttons), the steps all locked, then one compact "Next step: Assign an advisor" box with the existing Assign flow.
 */
function UnassignedPane({ student, onAssign }) {
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [prefs, setPrefs] = useState(undefined);
  useEffect(() => {
    let alive = true;
    fetchStudentPreferences(student._id)
      .then((d) => alive && setPrefs(d?.preferences ?? null))
      .catch(() => alive && setPrefs(null));
    return () => {
      alive = false;
    };
  }, [student._id]);
  const first = student.fullName?.split(' ')[0] ?? 'The student';
  return (
    <div className="m05-jr m05-jr--embedded m05-ws-unassigned">
      <header className="m05-jr-ehead">
        <div className="m05-jr-ehead__who">
          <div className="m05-jr-ehead__title">
            <h2>{student.fullName}</h2>
            <StatusBadge status={student.workflow?.status || 'Not Started'} />
            <span className="m05-jr-ehead__pill is-warning">Unassigned</span>
          </div>
          <p className="m05-jr-ehead__meta">{[student.major === 'UNDECLARED' ? 'Undeclared' : student.major, `semester ${student.currentSemester}`].join(' · ')}</p>
        </div>
        <div className="m05-jr-ehead__actions">
          <Button variant="secondary" icon="sliders" onClick={() => setPrefsOpen(true)}>
            Preferences
          </Button>
          <Button variant="secondary" icon="user" as={Link} to={`/advising-students/${student._id}`}>
            Student profile
          </Button>
        </div>
      </header>
      <StudentScheduleSteps compact student={{ _id: student._id, fullName: student.fullName }} here={-1} lockedAll="Assign an advisor first" />
      <div className="m05-ws-next">
        <div>
          <span className="m05-ws-next__label">Next step</span>
          <strong>Assign an advisor</strong>
          <span className="m05-ws-next__text">{`The advisor builds the schedule. Once assigned, ${first} moves to Choose courses.`}</span>
        </div>
        <Button variant="primary" icon="userPlus" onClick={onAssign}>
          Assign advisor
        </Button>
      </div>
      <PreferencesModal open={prefsOpen} onClose={() => setPrefsOpen(false)} name={student.fullName} preferences={prefs ?? null} />
    </div>
  );
}
