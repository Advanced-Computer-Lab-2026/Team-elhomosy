import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { PageHeader, FlowSteps, SearchBar, Tabs, DataTable, StatusBadge, Pagination, EmptyState, Alert, Button, Badge } from '../../../components/ui';
import { useUrlFilters } from '../../../hooks';
import { useAuth } from '../../../context/AuthContext';
import { errorMessage } from '../../../api/client';
import { fetchAdvisingSchedules, fetchAdvisingFilterOptions, scheduleStatusLabel } from '../advisingSchedules';
import { majorLabel } from '../removalRequests';
import { ADVISING_FLOW } from '../flow';
import InlineChipFilter from '../../m04-students/components/InlineChipFilter.jsx';
import '../../m04-students/students.css'; // InlineChipFilter's toolbar button style (.m04-tool)
import '../advising-schedules.css';

const FILTER_KEYS = ['status', 'advisor', 'major'];
const MAJOR_OPTIONS = ['CS', 'DMET', 'UNDECLARED'].map((m) => ({ value: m, label: majorLabel(m) }));
// The status tabs, in the order "All" lists them: what still needs work first.
const STATUSES = ['draft', 'ready_for_review', 'processed'];
const PAGE_SIZE = 20;

/** The list's query (search, advisor, major) for one status, one page. */
function queryFor({ search, filters, status, page, limit }) {
  const q = new URLSearchParams();
  if (search) q.set('search', search);
  ['advisor', 'major'].forEach((k) => filters[k]?.length && q.set(k, filters[k].join(',')));
  if (status) q.set('status', status);
  q.set('page', String(page));
  q.set('limit', String(limit));
  return q.toString();
}

/**
 * Items [from, to) of one status's list (newest first, as the API sorts), fetched with whole API pages of `limit`
 * (at most two calls: the range can straddle a page boundary).
 */
async function fetchRange(base, status, from, to, limit) {
  if (to <= from) return [];
  const firstPage = Math.floor(from / limit) + 1;
  const lastPage = Math.floor((to - 1) / limit) + 1;
  const pages = await Promise.all(
    Array.from({ length: lastPage - firstPage + 1 }, (_, i) => fetchAdvisingSchedules(queryFor({ ...base, status, page: firstPage + i, limit })))
  );
  const items = pages.flatMap((p) => p.items);
  const start = from - (firstPage - 1) * limit;
  return items.slice(start, start + (to - from));
}

/**
 * MODULE 9 (reqs 79-82): the current term's advising schedules, step 3 of the advising flow.
 * An Advisor sees their own advising students' schedules; the Coordinator sees every one (and gets the Advisor filter).
 *   toolbar  search (name or student ID) · Advisor (coordinator) · Major
 *   tabs     All · Draft · Ready for Student Review · Processed, with counts (?status= in the URL)
 *   table    Student · Major · Sem · Advisor · Status; a row (or Enter on it) opens the schedule, where its
 *            validation issues (79) and the Ready (80), Process (81) and Reopen (82) actions are
 * "All" lists Draft, then Ready for Student Review, then Processed (newest first inside each). The API sorts only by
 * date, so the page asks for each status's count and then fetches the slice of each status that falls on this page.
 */
export default function AdvisingSchedulesPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const isCoordinator = user?.role === 'coordinator';
  const { search, setSearch, filters, setFilters, page, setPage } = useUrlFilters(FILTER_KEYS, { pageSize: PAGE_SIZE });
  const tab = STATUSES.includes(filters.status?.[0]) ? filters.status[0] : 'all';
  const [counts, setCounts] = useState(null); // { draft, ready_for_review, processed }
  const [rows, setRows] = useState([]);
  const [term, setTerm] = useState(null);
  const [advisors, setAdvisors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!isCoordinator) return undefined;
    let cancelled = false;
    fetchAdvisingFilterOptions()
      .then((res) => !cancelled && setAdvisors(res.advisors))
      .catch(() => {}); // search and the other filters still work
    return () => {
      cancelled = true;
    };
  }, [isCoordinator]);

  const advisorKey = (filters.advisor ?? []).join(',');
  const majorKey = (filters.major ?? []).join(',');
  useEffect(() => {
    let cancelled = false;
    const base = { search, filters: { advisor: advisorKey ? advisorKey.split(',') : [], major: majorKey ? majorKey.split(',') : [] } };
    setLoading(true);
    setError('');
    (async () => {
      // one count per status (limit 1), for the tab pills and for slicing "All"
      const totals = await Promise.all(STATUSES.map((status) => fetchAdvisingSchedules(queryFor({ ...base, status, page: 1, limit: 1 }))));
      const nextCounts = Object.fromEntries(STATUSES.map((s, i) => [s, totals[i].total]));
      const from = (page - 1) * PAGE_SIZE;
      let items;
      if (tab !== 'all') {
        items = (await fetchAdvisingSchedules(queryFor({ ...base, status: tab, page, limit: PAGE_SIZE }))).items;
      } else {
        let start = 0;
        const parts = await Promise.all(
          STATUSES.map((status) => {
            const c = nextCounts[status];
            const a = Math.max(0, from - start);
            const b = Math.min(c, from + PAGE_SIZE - start);
            start += c;
            return fetchRange(base, status, a, b, PAGE_SIZE);
          })
        );
        items = parts.flat();
      }
      return { nextCounts, items, term: totals[0].term };
    })()
      .then(({ nextCounts, items, term: t }) => {
        if (cancelled) return;
        setCounts(nextCounts);
        setRows(items);
        setTerm(t);
      })
      .catch((err) => !cancelled && setError(errorMessage(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [search, advisorKey, majorKey, tab, page, reload]);

  const allCount = counts ? STATUSES.reduce((sum, s) => sum + counts[s], 0) : null;
  const total = tab === 'all' ? allCount ?? 0 : counts?.[tab] ?? 0;
  const tabs = [
    { id: 'all', label: 'All', count: allCount ?? undefined },
    ...STATUSES.map((s) => ({ id: s, label: scheduleStatusLabel(s), count: counts?.[s] })),
  ];

  // setFilters replaces every key, so the others are passed along each time
  const setTab = (id) => setFilters({ ...filters, status: id === 'all' ? [] : [id] });
  const setQuick = (key, values) => setFilters({ ...filters, [key]: values });
  const quick = useMemo(
    () => [
      ...(isCoordinator
        ? [{ id: 'advisor', label: 'Advisor', options: [{ value: 'none', label: 'Unassigned' }, ...advisors.map((a) => ({ value: a._id, label: a.fullName }))] }]
        : []),
      { id: 'major', label: 'Major', options: MAJOR_OPTIONS },
    ],
    [isCoordinator, advisors]
  );

  const hasSearchOrFilter = Boolean(search) || Boolean(filters.advisor?.length) || Boolean(filters.major?.length);
  const clearAll = () => {
    setSearch('');
    setFilters({ status: filters.status ?? [] });
  };
  const openDetails = (r) => navigate(`/advising-schedules/${r._id}`, { state: { listSearch: location.search } });

  let empty;
  if (hasSearchOrFilter) {
    empty = (
      <EmptyState
        icon="search"
        title="No schedules match"
        description="Try another name or ID, or clear the filters."
        action={
          <Button size="sm" onClick={clearAll}>
            Clear
          </Button>
        }
      />
    );
  } else if (tab !== 'all' && allCount) {
    empty = <EmptyState icon="calendar" title={`No ${scheduleStatusLabel(tab).toLowerCase()} schedules`} description="Schedules in this status show here. Try another tab." />;
  } else {
    empty = (
      <EmptyState
        icon="calendar"
        title="No advising schedules yet"
        description={isCoordinator ? 'Advising schedules appear here once a draft is created for the current term.' : "Your advising students' schedules appear here once a draft is created for them."}
      />
    );
  }

  return (
    <>
      <PageHeader title="Advising schedules" titleAside={term?.name ? <span className="m09-as-term">{`· ${term.name}`}</span> : null} />
      <FlowSteps steps={ADVISING_FLOW} current={2} label="Advising students' scheduling steps" />

      <div className="m09-as-toolbar">
        <SearchBar value={search} onSearch={setSearch} placeholder="Search by name or student ID" />
        {quick.map((def) => (
          <InlineChipFilter key={def.id} def={def} selected={filters[def.id] ?? []} onChange={(v) => setQuick(def.id, v)} listAll className="m09-as-tool" />
        ))}
      </div>

      {error && (
        <Alert tone="danger" title="Could not load the schedules">
          {error}{' '}
          <Button size="sm" variant="secondary" onClick={() => setReload((n) => n + 1)}>
            Try again
          </Button>
        </Alert>
      )}

      <div className="m09-as-list">
        <Tabs tabs={tabs} value={tab} onChange={setTab} label="Schedule status" />
        <DataTable
          caption="Advising schedules"
          loading={loading}
          roomy
          rows={rows}
          // pass the list's search / filters / page along, so the details page's breadcrumb comes back to the same results
          onRowClick={openDetails}
          columns={[
            {
              key: 'student',
              header: 'Student',
              render: (r) => (
                <span className="m09-as-student">
                  <span className="m09-as-student__name">{r.student?.fullName ?? 'Unknown student'}</span>
                  {r.student?.studentId && <span className="m09-as-student__id">{r.student.studentId}</span>}
                </span>
              ),
            },
            { key: 'major', header: 'Major', render: (r) => (r.student ? majorLabel(r.student.major) : '—') },
            { key: 'sem', header: 'Sem', render: (r) => r.student?.currentSemester ?? '—' },
            ...(isCoordinator ? [{ key: 'advisor', header: 'Advisor', render: (r) => r.advisor?.fullName ?? <Badge tone="warning">Unassigned</Badge> }] : []),
            { key: 'status', header: 'Status', render: (r) => <StatusBadge status={scheduleStatusLabel(r.status)} /> },
          ]}
          empty={empty}
        />
      </div>

      <Pagination page={page} total={total} pageSize={PAGE_SIZE} onChange={setPage} />
    </>
  );
}
