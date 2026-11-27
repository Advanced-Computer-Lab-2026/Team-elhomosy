import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ActiveChips, Alert, Avatar, Button, DataTable, EmptyState, FilterButton, PageHeader, Pagination, SearchBar, SegmentedControl, StatusBadge, useFitRows, useToast } from '../../../components/ui';
import { useAuth } from '../../../context/AuthContext';
import { MAJORS, ADVISING_REASON_LABELS, ADVISING_WORKFLOW_STATUSES, PENDING_REQUEST_TYPE_LABELS } from '../../../constants/enums';
import { errorMessage } from '../../../api/client';
import { fetchAdvisingData, invalidateAdvisingData } from '../journey/queue';
import { createDraftSchedule } from '../../m06-catalogue/draftScheduleApi';
import { viewerNextStep } from '../journey/continueAction';
import AssignAdvisorModal from '../components/AssignAdvisorModal';
import { majorLabel } from '../utils';
import useAdvisorFilterOptions from '../useAdvisorFilterOptions';
import InlineChipFilter from '../../m04-students/components/InlineChipFilter.jsx';
import '../../m04-students/students.css'; // InlineChipFilter's toolbar button style (.m04-tool)
import '../advising-students.css';

const ROW_HEIGHT = 64; // one fixed row height (px); rows per page = what fits on the screen (useFitRows)
const MORE_KEYS = ['advisor', 'major', 'semester', 'reason', 'pendingType'];
const toOptions = (labels) => Object.entries(labels).map(([value, label]) => ({ value, label }));

// the students + schedules + drafts loader is shared with Advising scheduling (journey/queue.js)
const fetchAll = fetchAdvisingData;

// The view switch: an Advisor gets "Mine | All" (Mine = the students assigned to them, what the page opens on); the Coordinator, who has no
// students of their own, keeps "All | Needs action" (the students with an action for the viewer in "Your next step").

/**
 * MODULE 5 (reqs 50, 51, 52) + the entry to each student's schedule journey (reqs 62-82). Advisors AND the Coordinator.
 *  - 50/51: the student, their advisor and the workflow status; the details page (req 53) has the blocking step + time
 *  - 51: search by student ID or name (the e-mail matches too)
 *  - 52: "Needs action | All", Status in the toolbar; Advisor, Major, Semester, Reason, Pending request under Filters
 *  - Continue: one button per row to the step the student's schedule is on (continueAction), or Start schedule
 * Search, filters and page live in the URL (All by default; ?status=needs-action = Needs action). The lists are loaded once (same
 * APIs), then searched, filtered and sorted here: last updated first. A row opens the student's page.
 */
export default function AdvisingStudentsPage() {
  return <AdvisingStudentsList />;
}

/** "a,b" <-> ["a","b"] in the URL */
const listParam = (params, key) => (params.get(key) ? params.get(key).split(',') : []);

function AdvisingStudentsList() {
  const location = useLocation();
  const fromHere = { from: location.pathname + location.search }; // a child's BackLink returns to this list as it is
  const navigate = useNavigate();
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const search = params.get('search') ?? '';
  const page = Number(params.get('page') ?? 1) || 1;
  const values = useMemo(() => {
    const v = Object.fromEntries(['status', ...MORE_KEYS].map((k) => [k, listParam(params, k)]));
    v.status = v.status.filter((x) => x !== 'needs-action' && x !== 'mine' && x !== 'all'); // the presets are not statuses
    return v;
  }, [params]);
  const advisorOptions = useAdvisorFilterOptions({ includeMe: user?.role === 'advisor', selfId: user?._id });
  const toast = useToast();
  const isCoordinator = user?.role === 'coordinator';
  // ?status= : none or "all" = everyone · "needs-action" = Needs action (coordinator) · a list of statuses = those
  // ?view= (advisors): none = Mine, the default (their own students) · "all" = every advising student
  const statusParam = params.get('status');
  const needsAction = isCoordinator && statusParam === 'needs-action';
  const mineOnly = !isCoordinator && params.get('view') !== 'all';
  const preset = needsAction ? 'needs-action' : '';

  const [data, setData] = useState({ students: [], schedules: null, drafts: null });
  const [starting, setStarting] = useState(null); // the student whose draft is being started
  const [assigning, setAssigning] = useState(null); // Coordinator: the unassigned student getting an advisor (req 14)
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    if (reload > 0) invalidateAdvisingData(); // after a change (assign an advisor, try again): fresh lists
    fetchAll()
      .then((d) => !cancelled && setData(d))
      .catch((err) => !cancelled && setError(errorMessage(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [reload]);

  const update = useCallback(
    (changes, { keepPage = false } = {}) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          Object.entries(changes).forEach(([k, v]) => {
            const val = Array.isArray(v) ? v.join(',') : v;
            if (val == null || val === '' || val === false) next.delete(k);
            else next.set(k, val === true ? '1' : String(val));
          });
          if (!keepPage) next.delete('page');
          return next;
        },
        { replace: true }
      ),
    [setParams]
  );

  // rows per page = the whole rows that fit in the space left (the lists are loaded once, so this only slices them)
  const fit = useFitRows({ rowHeight: ROW_HEIGHT, watch: loading, page, onPage: (p) => update({ page: p }, { keepPage: true }) });

  const moreDefs = [
    { id: 'advisor', label: 'Advisor', options: advisorOptions, multiple: true },
    { id: 'major', label: 'Major', options: MAJORS.map((m) => ({ value: m, label: majorLabel(m) })), multiple: true },
    { id: 'semester', label: 'Semester', options: Array.from({ length: 10 }, (_, i) => ({ value: String(i + 1), label: `Semester ${i + 1}` })), multiple: true },
    { id: 'reason', label: 'Advising reason', options: toOptions(ADVISING_REASON_LABELS), multiple: true },
    { id: 'pendingType', label: 'Pending request', options: toOptions(PENDING_REQUEST_TYPE_LABELS), multiple: true },
  ];
  const moreValues = Object.fromEntries(moreDefs.map((d) => [d.id, values[d.id]]));
  const statusDef = { id: 'status', label: 'Status', options: ADVISING_WORKFLOW_STATUSES };

  const { students } = data;
  // the current term's schedule and draft of each student, by student id
  const scheduleOf = useMemo(() => new Map((data.schedules ?? []).filter((x) => x.student).map((x) => [String(x.student._id), x])), [data.schedules]);
  const draftOf = useMemo(() => new Map((data.drafts ?? []).map((x) => [String(x.student?._id), x])), [data.drafts]);

  // ------------------------------------------------------------ search, filter, sort (client side)
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const has = (k, v) => values[k].length === 0 || values[k].includes(v);
    return students
      .map((s) => {
        const mineStudent = Boolean(s.advisor?._id) && s.advisor._id === user?._id;
        // without the schedules list (it failed), only the steps that don't need it are offered
        const next = viewerNextStep({
          student: s,
          schedule: data.schedules ? scheduleOf.get(String(s._id)) ?? null : { status: 'unknown' },
          draft: draftOf.get(String(s._id)) ?? null,
          userId: user?._id,
          role: user?.role,
        });
        return { ...s, mineStudent, next };
      })
      // "Needs action" = exactly the rows with an action for the viewer
      .filter((s) => !needsAction || Boolean(s.next?.label))
      // "Mine" = the Advisor's own students
      .filter((s) => !mineOnly || s.mineStudent)
      .filter((s) => !q || [s.fullName, s.studentId, s.email].some((v) => v?.toLowerCase().includes(q)))
      .filter((s) => has('status', s.workflow?.status ?? ''))
      .filter((s) => values.advisor.length === 0 || values.advisor.some((a) => (a === 'me' ? s.mineStudent : a === 'none' ? !s.advisor : s.advisor?._id === a)))
      .filter((s) => has('major', s.major))
      .filter((s) => has('semester', String(s.currentSemester)))
      .filter((s) => values.reason.length === 0 || (s.advisingReasons ?? []).some((r) => values.reason.includes(r)))
      .filter((s) => values.pendingType.length === 0 || (s.workflow?.pendingRequestTypes ?? []).some((t) => values.pendingType.includes(t)))
      .sort((a, b) => new Date(b.workflow?.updatedAt ?? 0) - new Date(a.workflow?.updatedAt ?? 0)); // last updated first
  }, [students, search, values, user?._id, user?.role, needsAction, mineOnly, isCoordinator, data.schedules, scheduleOf, draftOf]);
  const shownPage = Math.min(page, Math.max(1, Math.ceil(rows.length / fit.size)));
  const pageRows = rows.slice((shownPage - 1) * fit.size, shownPage * fit.size);

  const anyFilter = Boolean(search) || Object.values(values).some((v) => v.length > 0);
  // Clear keeps the view (Mine / Needs action / All) and drops the search and filters
  const clearAll = () => update({ search: '', status: preset, ...Object.fromEntries(MORE_KEYS.map((k) => [k, []])) });

  // "Start schedule": create the draft (the existing API), then open step 1
  const start = async (s) => {
    setStarting(s._id);
    try {
      await createDraftSchedule(s._id);
      invalidateAdvisingData();
      toast(`${s.fullName}'s draft started`);
      navigate(s.next.to, { state: fromHere });
    } catch (err) {
      toast(errorMessage(err), { tone: 'danger' });
      setStarting(null);
    }
  };

  // ------------------------------------------------------------ "Your next step": a text link, only when it is the viewer's
  const stop = { onClick: (e) => e.stopPropagation(), onKeyDown: (e) => e.stopPropagation() };
  const nextStepCell = (s) => {
    const n = s.next;
    if (!n) return null;
    const label = n.label;
    // a real button, the same size on every row (secondary, small, 150px)
    if (n.assign) {
      return (
        <Button size="sm" variant="secondary" className="m05-as-nextbtn" {...stop} onClick={(e) => { e.stopPropagation(); setAssigning(s); }}>
          {label}
        </Button>
      );
    }
    if (n.create) {
      return (
        <Button size="sm" variant="secondary" className="m05-as-nextbtn" loading={starting === s._id} disabled={Boolean(starting)} {...stop} onClick={(e) => { e.stopPropagation(); start(s); }}>
          {label}
        </Button>
      );
    }
    return (
      <Button size="sm" variant="secondary" className="m05-as-nextbtn" as={Link} to={n.to} state={fromHere} {...stop}>
        {label}
      </Button>
    );
  };

  // ------------------------------------------------------------ the Advisor: "You" (the viewer's own), "Unassigned" (orange text), or the name
  const advisorOf = (s) =>
    !s.advisor ? (
      <span className="m05-as-adv m05-as-adv--none">Unassigned</span>
    ) : s.advisor._id === user?._id ? (
      <strong className="m05-as-adv">You</strong>
    ) : (
      <span className="m05-as-adv" title={s.advisor.fullName}>
        {s.advisor.fullName}
      </span>
    );

  // ------------------------------------------------------------ columns
  const columns = [
    {
      key: 'name',
      header: 'Student',
      render: (s) => (
        <span className="m05-as-who">
          <Avatar name={s.fullName} size={32} />
          <span className="m05-as-who__text">
            <span className="m05-as-who__name" title={s.fullName}>
              {s.fullName}
            </span>
            <span className="m05-as-who__mail" title={s.email}>
              {s.email}
            </span>
            {/* phones: the Advisor goes under the name (its column is hidden there) */}
            <span className="m05-as-who__adv">{advisorOf(s)}</span>
          </span>
        </span>
      ),
    },
    { key: 'studentId', header: 'ID', render: (s) => <span className="ot-mono m05-as-id">{s.studentId}</span> },
    { key: 'advisor', header: 'Advisor', render: advisorOf },
    {
      key: 'status',
      header: 'Workflow status', // left-aligned, like the other text columns
      render: (s) => (
        <span className="m05-as-status">
          {s.workflow?.status ? <StatusBadge status={s.workflow.status} /> : <span className="ot-muted">—</span>}
          {/* phones: the next step goes under the status (the column is hidden there) */}
          {s.next && <span className="m05-as-status__next">{nextStepCell(s)}</span>}
        </span>
      ),
    },
    {
      key: 'continue',
      header: 'Your next step',
      render: (s) => <span className="m05-as-action">{nextStepCell(s)}</span>,
    },
  ];

  let empty;
  if (!anyFilter && mineOnly) {
    empty = (
      <EmptyState
        icon="users"
        title="No students assigned to you"
        description="The coordinator assigns advising students to you."
        action={
          <Button size="sm" onClick={() => update({ view: 'all' })}>
            Show all students
          </Button>
        }
      />
    );
  } else if (!anyFilter && needsAction) {
    empty = (
      <EmptyState
        icon="checkCircle"
        title="Nothing needs your action"
        description={isCoordinator ? 'No unassigned students and no decisions waiting.' : 'Your students are waiting on someone else, or their schedules are done.'}
        action={
          <Button size="sm" onClick={() => update({ status: '' })}>
            Show all students
          </Button>
        }
      />
    );
  } else if (anyFilter) {
    empty = (
      <EmptyState
        icon="search"
        title="No students match"
        description="Try another search or clear the filters."
        action={
          <Button size="sm" onClick={clearAll}>
            Clear filters
          </Button>
        }
      />
    );
  } else {
    empty = <EmptyState icon="users" title="No advising students yet" description="Advising students appear here once they are added." />;
  }

  return (
    <>
      <PageHeader title="Advising Students" />

      <div className="m05-as-toolbar">
        <div className="m05-as-search">
          <SearchBar value={search} onSearch={(v) => update({ search: v })} placeholder="Search Name or ID" label="Search advising students by name, student ID or email" />
        </div>
        <SegmentedControl
          shape="pill"
          label="Which students"
          options={
            isCoordinator
              ? [
                  { value: 'all', label: 'All' },
                  { value: 'needs-action', label: 'Needs action' },
                ]
              : [
                  { value: 'mine', label: 'My students' },
                  { value: 'all', label: 'All' },
                ]
          }
          value={isCoordinator ? preset || 'all' : mineOnly ? 'mine' : 'all'}
          onChange={(v) => (isCoordinator ? update({ status: v === 'all' ? '' : v }) : update({ view: v === 'all' ? 'all' : '' }))}
        />
        <InlineChipFilter def={statusDef} selected={values.status} onChange={(v) => update({ status: v })} className="m05-as-tool" />
        <FilterButton defs={moreDefs} values={moreValues} onChange={(next) => update(Object.fromEntries(moreDefs.map((d) => [d.id, next[d.id] ?? []])))} />
      </div>

      <div className="m05-as-meta">
        <span className="m05-as-chips">
          <ActiveChips defs={moreDefs} values={moreValues} onChange={(next) => update(Object.fromEntries(moreDefs.map((d) => [d.id, next[d.id] ?? []])))} />
          {anyFilter && (
            <button type="button" className="m05-as-clear" onClick={clearAll}>
              Clear all
            </button>
          )}
        </span>
        <span className="m05-as-count" aria-live="polite">
          {/* the footer says "Showing 1–10 of 11"; only a narrowed list adds the one thing it does not */}
          {!loading && rows.length !== students.length ? `Filtered from ${students.length} students` : ''}
        </span>
      </div>

      {error && (
        <Alert tone="danger" title="Could not load the advising students">
          {error}{' '}
          <Button size="sm" variant="secondary" onClick={() => setReload((n) => n + 1)}>
            Try again
          </Button>
        </Alert>
      )}

      {/* is-short: fewer rows than a full page, so there is empty card under the last row: it gets the same grey line as the others
            (on a full page the last row meets the card's own border, so no second line is added) */}
      <div className={`m05-as-table ot-fit${!loading && pageRows.length > 0 && pageRows.length < fit.size ? ' is-short' : ''}`} ref={fit.ref}>
        {loading ? (
          <div className="ot-tablewrap m05-as-skel" role="status" aria-label="Loading">
            {Array.from({ length: 6 }, (_, i) => (
              <span key={i} className="m05-as-skel__row">
                <span className="m05-as-skel__dot" />
                <span className="m05-as-skel__bar" style={{ width: '28%' }} />
                <span className="m05-as-skel__bar" style={{ width: '12%' }} />
                <span className="m05-as-skel__bar" style={{ width: '18%' }} />
                <span className="m05-as-skel__bar" style={{ width: '22%' }} />
              </span>
            ))}
          </div>
        ) : (
          !error && (
            <DataTable
              caption="Advising students"
              rows={pageRows}
              roomy
              onRowClick={(s) => navigate(`/advising-students/${s._id}`, { state: fromHere })}
              columns={columns}
              empty={empty}
            />
          )
        )}
      </div>

      <AssignAdvisorModal
        student={assigning}
        open={Boolean(assigning)}
        onClose={() => setAssigning(null)}
        onDone={() => {
          setAssigning(null);
          setReload((n) => n + 1); // the row now offers "Start schedule"
        }}
      />

      <div className="ot-fit-foot">
        {!loading && <Pagination inline page={shownPage} total={rows.length} pageSize={fit.size} onChange={(p) => update({ page: p }, { keepPage: true })} label="Advising students pages" />}
      </div>
    </>
  );
}
