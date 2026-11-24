import { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ActiveChips, Alert, Avatar, Badge, Button, DataTable, EmptyState, FilterButton, PageHeader, Pagination, SearchBar, StatusBadge } from '../../../components/ui';
import { useAuth } from '../../../context/AuthContext';
import { MAJORS, ADVISING_REASON_LABELS, ADVISING_WORKFLOW_STATUSES, PENDING_REQUEST_TYPE_LABELS } from '../../../constants/enums';
import { errorMessage } from '../../../api/client';
import { fetchAdvisingStudents } from '../api';
import { majorLabel } from '../utils';
import useAdvisorFilterOptions from '../useAdvisorFilterOptions';
import InlineChipFilter from '../../m04-students/components/InlineChipFilter.jsx';
import '../../m04-students/students.css'; // InlineChipFilter's toolbar button style (.m04-tool)
import '../advising-students.css';

const PAGE_SIZE = 20;
const MORE_KEYS = ['advisor', 'major', 'semester', 'reason', 'pendingType'];
const toOptions = (labels) => Object.entries(labels).map(([value, label]) => ({ value, label }));

/** Every advising student (the list API pages at 100). */
async function fetchAll() {
  const first = await fetchAdvisingStudents('page=1&limit=100');
  const pages = Math.ceil(first.total / 100);
  const rest = await Promise.all(Array.from({ length: Math.max(0, pages - 1) }, (_, i) => fetchAdvisingStudents(`page=${i + 2}&limit=100`)));
  return [first, ...rest].flatMap((p) => p.items);
}

/**
 * MODULE 5, Advisor (reqs 50, 51, 52): every advising student (other advisors' too).
 *  - 50/51: the list shows the student, their advisor and the workflow status; the details page (req 53) shows the
 *           blocking step and the last update time
 *  - 51: search by student ID or name (the e-mail matches too)
 *  - 52: Status in the toolbar; Advisor ("Me" first), Major, Semester, Reason and Pending request under Filters
 * Search, filters and page live in the URL (?advisor=me shows my own students). The students are loaded once (same
 * API), then searched, filtered and sorted here (the API has no semester filter): last updated first.
 * Coordinators use the Students page (Module 4), which has the Assign / Reassign button (req 14); they are redirected.
 */
export default function AdvisingStudentsPage() {
  const { user } = useAuth();
  const { search } = useLocation();
  if (user?.role === 'coordinator') {
    const params = new URLSearchParams(search);
    params.set('type', 'advising');
    return <Navigate replace to={`/students?${params}`} />;
  }
  return <AdvisingStudentsList />;
}

/** "a,b" <-> ["a","b"] in the URL */
const listParam = (params, key) => (params.get(key) ? params.get(key).split(',') : []);

function AdvisingStudentsList() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const search = params.get('search') ?? '';
  const page = Number(params.get('page') ?? 1) || 1;
  const values = useMemo(
    () => Object.fromEntries(['status', ...MORE_KEYS].map((k) => [k, listParam(params, k)])),
    [params]
  );
  const advisorOptions = useAdvisorFilterOptions({ includeMe: true, selfId: user?._id });

  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    fetchAll()
      .then((items) => !cancelled && setStudents(items))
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

  // ------------------------------------------------------------ search, filter, sort (client side)
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const has = (k, v) => values[k].length === 0 || values[k].includes(v);
    return students
      .map((s) => ({ ...s, mineStudent: Boolean(s.advisor?._id) && s.advisor._id === user?._id }))
      .filter((s) => !q || [s.fullName, s.studentId, s.email].some((v) => v?.toLowerCase().includes(q)))
      .filter((s) => has('status', s.workflow?.status ?? ''))
      .filter((s) => values.advisor.length === 0 || values.advisor.some((a) => (a === 'me' ? s.mineStudent : a === 'none' ? !s.advisor : s.advisor?._id === a)))
      .filter((s) => has('major', s.major))
      .filter((s) => has('semester', String(s.currentSemester)))
      .filter((s) => values.reason.length === 0 || (s.advisingReasons ?? []).some((r) => values.reason.includes(r)))
      .filter((s) => values.pendingType.length === 0 || (s.workflow?.pendingRequestTypes ?? []).some((t) => values.pendingType.includes(t)))
      .sort((a, b) => new Date(b.workflow?.updatedAt ?? 0) - new Date(a.workflow?.updatedAt ?? 0)); // last updated first
  }, [students, search, values, user?._id]);
  const pageRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const anyFilter = Boolean(search) || Object.values(values).some((v) => v.length > 0);
  const clearAll = () => update({ search: '', status: [], ...Object.fromEntries(MORE_KEYS.map((k) => [k, []])) });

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
            <span className="m05-as-who__id ot-mono">{s.studentId}</span>
          </span>
        </span>
      ),
    },
    {
      key: 'advisor',
      header: 'Advisor',
      render: (s) =>
        !s.advisor ? (
          <Badge tone="warning">Unassigned</Badge>
        ) : s.mineStudent ? (
          <strong>You</strong>
        ) : (
          <span className="m05-as-ellipsis" title={s.advisor.fullName}>
            {s.advisor.fullName}
          </span>
        ),
    },
    { key: 'status', header: 'Workflow status', render: (s) => (s.workflow?.status ? <StatusBadge status={s.workflow.status} /> : <span className="ot-muted">—</span>) },
  ];

  let empty;
  if (anyFilter) {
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
              onRowClick={(s) => navigate(`/advising-students/${s._id}`)}
              columns={columns}
              empty={empty}
            />
          )
        )}
      </div>

      {!loading && rows.length > PAGE_SIZE && <Pagination page={page} total={rows.length} pageSize={PAGE_SIZE} onChange={(p) => update({ page: p }, { keepPage: true })} />}
    </>
  );
}
