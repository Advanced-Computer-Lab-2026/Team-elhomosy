import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ActiveChips, Alert, Avatar, Button, DataTable, EmptyState, FilterButton, PageHeader, Pagination, SearchBar, SegmentedControl, StatusBadge, useToast } from '../../../components/ui';
import { useAuth } from '../../../context/AuthContext';
import { MAJORS, ADVISING_REASON_LABELS, ADVISING_WORKFLOW_STATUSES, PENDING_REQUEST_TYPE_LABELS } from '../../../constants/enums';
import { errorMessage } from '../../../api/client';
import { fetchAdvisingStudents } from '../api';
import { fetchAdvisingSchedules } from '../../m09-schedules/advisingSchedules';
import { fetchDrafts } from '../../m07-offerings/api';
import { createDraftSchedule } from '../../m06-catalogue/draftScheduleApi';
import { viewerNextStep } from '../journey/continueAction';
import AssignAdvisorModal from '../components/AssignAdvisorModal';
import { majorLabel } from '../utils';
import useAdvisorFilterOptions from '../useAdvisorFilterOptions';
import InlineChipFilter from '../../m04-students/components/InlineChipFilter.jsx';
import '../../m04-students/students.css'; // InlineChipFilter's toolbar button style (.m04-tool)
import '../advising-students.css';

const PAGE_SIZE = 20;
const MORE_KEYS = ['advisor', 'major', 'semester', 'reason', 'pendingType'];
const toOptions = (labels) => Object.entries(labels).map(([value, label]) => ({ value, label }));

/** Every page of a list API that pages at 100. */
async function allPages(fetchPage) {
  const first = await fetchPage(1);
  const pages = Math.ceil((first.total ?? 0) / 100);
  const rest = await Promise.all(Array.from({ length: Math.max(0, pages - 1) }, (_, i) => fetchPage(i + 2)));
  return [first, ...rest].flatMap((p) => p.items);
}

/**
 * Every advising student, plus what decides the "Continue" button: the current term's schedules (status, courses)
 * and the drafts' group progress. The last two are optional: if one fails, Continue falls back to the student's page.
 */
async function fetchAll() {
  const [students, schedules, drafts] = await Promise.all([
    allPages((page) => fetchAdvisingStudents(`page=${page}&limit=100`)),
    allPages((page) => fetchAdvisingSchedules(`page=${page}&limit=100`)).catch(() => null),
    fetchDrafts()
      .then((d) => d.items)
      .catch(() => null),
  ]);
  return { students, schedules, drafts };
}

// "Needs action" (the default view) = the students with an action for the viewer in "Your next step".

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
    v.status = v.status.filter((x) => x !== 'needs-action' && x !== 'all'); // the presets are not statuses
    return v;
  }, [params]);
  const advisorOptions = useAdvisorFilterOptions({ includeMe: user?.role === 'advisor', selfId: user?._id });
  const toast = useToast();
  const isCoordinator = user?.role === 'coordinator';
  // ?status= : none or "all" = everyone (default) · "needs-action" = Needs action · a list of statuses = those
  const statusParam = params.get('status');
  const needsAction = statusParam === 'needs-action';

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
      .filter((s) => !q || [s.fullName, s.studentId, s.email].some((v) => v?.toLowerCase().includes(q)))
      .filter((s) => has('status', s.workflow?.status ?? ''))
      .filter((s) => values.advisor.length === 0 || values.advisor.some((a) => (a === 'me' ? s.mineStudent : a === 'none' ? !s.advisor : s.advisor?._id === a)))
      .filter((s) => has('major', s.major))
      .filter((s) => has('semester', String(s.currentSemester)))
      .filter((s) => values.reason.length === 0 || (s.advisingReasons ?? []).some((r) => values.reason.includes(r)))
      .filter((s) => values.pendingType.length === 0 || (s.workflow?.pendingRequestTypes ?? []).some((t) => values.pendingType.includes(t)))
      .sort((a, b) => new Date(b.workflow?.updatedAt ?? 0) - new Date(a.workflow?.updatedAt ?? 0)); // last updated first
  }, [students, search, values, user?._id, user?.role, needsAction, isCoordinator, data.schedules, scheduleOf, draftOf]);
  const pageRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const anyFilter = Boolean(search) || Object.values(values).some((v) => v.length > 0);
  // Clear keeps the view (Needs action / All) and drops the search and filters
  const clearAll = () => update({ search: '', status: needsAction ? 'needs-action' : '', ...Object.fromEntries(MORE_KEYS.map((k) => [k, []])) });

  // "Start schedule": create the draft (the existing API), then open step 1
  const start = async (s) => {
    setStarting(s._id);
    try {
      await createDraftSchedule(s._id);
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
    if (n.assign) {
      return (
        <button type="button" className="m05-as-next" {...stop} onClick={(e) => { e.stopPropagation(); setAssigning(s); }}>
          {label}
        </button>
      );
    }
    if (n.create) {
      return (
        <button type="button" className="m05-as-next" disabled={Boolean(starting)} aria-busy={starting === s._id || undefined} {...stop} onClick={(e) => { e.stopPropagation(); start(s); }}>
          {starting === s._id ? 'Starting…' : label}
        </button>
      );
    }
    return (
      <Link className="m05-as-next" to={n.to} state={fromHere} {...stop}>
        {label}
      </Link>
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
      header: 'Workflow status',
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
  if (!anyFilter && needsAction) {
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
      <PageHeader title="Advising students" />

      <div className="m05-as-toolbar">
        <div className="m05-as-search">
          <SearchBar value={search} onSearch={(v) => update({ search: v })} placeholder="Search name or ID" />
        </div>
        <SegmentedControl
          label="Which students"
          options={[
            { value: 'all', label: 'All' },
            { value: 'needs', label: 'Needs action' },
          ]}
          value={needsAction ? 'needs' : 'all'}
          onChange={(v) => update({ status: v === 'needs' ? 'needs-action' : '' })}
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
          {loading ? 'Loading…' : `Showing ${rows.length} of ${students.length}`}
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

      <div className="m05-as-table">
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

      {!loading && rows.length > PAGE_SIZE && <Pagination page={page} total={rows.length} pageSize={PAGE_SIZE} onChange={(p) => update({ page: p }, { keepPage: true })} />}
    </>
  );
}
