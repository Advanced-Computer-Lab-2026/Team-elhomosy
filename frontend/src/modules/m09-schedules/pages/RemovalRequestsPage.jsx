import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button, Calendar, EmptyState, SearchBar, TriageLayout, fitPageSize, primeFirstDetail, resetTriageDetails, timeAgo, useTriageSelection } from '../../../components/ui';
import { parallel, useApi, useUrlFilters } from '../../../hooks';
import { sharedRead } from '../../../api/sharedRead';
import { useAuth } from '../../../context/AuthContext';
import '../../m05-advisors/slot-changes.css';
import RemovalTriage, { loadRemovalDetail } from '../components/RemovalTriage';
import { fetchRemovalRequests, fetchRemovalFilterOptions, REMOVAL_STATUSES } from '../removalRequests';
import '../removal-requests.css';

const dayLabel = (d) => new Date(`${d}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const FILTER_KEYS = ['advisor', 'status', 'from', 'to']; // req 67: advisor, status, submission date
const isPending = (r) => r.status === 'Pending';

/** The URL keeps plain dates (YYYY-MM-DD); the API gets the start / end of those LOCAL days, so "to" is inclusive. Same as Module 5. */
function apiQuery(queryString) {
  const p = new URLSearchParams(queryString);
  const from = p.get('from');
  const to = p.get('to');
  if (from) p.set('from', new Date(`${from}T00:00:00`).toISOString());
  if (to) p.set('to', new Date(`${to}T23:59:59.999`).toISOString());
  return p.toString();
}

/**
 * MODULE 9 (reqs 65-69): mandatory-course removal requests as a split triage view.
 *  - 65: every request of the current term, all statuses, newest first (an Advisor sees the ones they made and those of their current students)
 *  - 66: search by student ID, course code or Advisor name / GUC email
 *  - 67: filter by Advisor, status, reason type and submission date range
 *  - 68-69: the open request on the right (RemovalTriage), decided by the Coordinator with a required reply
 * Search, filters, page and the open request (?open=) live in the URL.
 */
export default function RemovalRequestsPage() {
  const isAdvisor = useAuth().user?.role === 'advisor';
  // null until the list area has been measured (after the web font): the first list request then carries the final page size
  const [fitSize, setFitSize] = useState(null);
  const { search, setSearch, filters, setFilters, page, setPage, pageSize, queryString } = useUrlFilters(FILTER_KEYS, { pageSize: fitSize ?? fitPageSize() });
  const [reloadKey, setReloadKey] = useState(0);
  const [params] = useSearchParams();
  const openRef = useRef(null);
  openRef.current = params.get('open');
  const firstDone = useRef(false);
  // The first view: the list, the Advisor filter's options (Coordinator) and the request that opens by itself, together.
  const q = useApi(
    () =>
      parallel(
        {
          list: () => fetchRemovalRequests(apiQuery(queryString)),
          options: () => (isAdvisor ? Promise.resolve({ advisors: [] }) : sharedRead('m09:removal-options', fetchRemovalFilterOptions, { ttl: 60000 })),
        },
        { optional: ['options'] }
      ).then(async (r) => {
        if (!firstDone.current) await primeFirstDetail('removal', r.list.items, openRef.current, loadRemovalDetail);
        return r;
      }),
    [queryString, reloadKey, isAdvisor],
    { enabled: fitSize != null }
  );
  useEffect(() => {
    if (q.ready) firstDone.current = true;
  }, [q.ready]);
  const data = q.data?.list ?? { items: [], total: 0, term: null };
  const advisors = q.data?.options?.advisors ?? [];
  const triage = useTriageSelection(data.items, { isPending });

  const filterDefs = useMemo(
    () => [
      { id: 'status', label: 'Status', options: REMOVAL_STATUSES, multiple: true },
      ...(isAdvisor ? [] : [{ id: 'advisor', label: 'Advisor', options: advisors.map((a) => ({ value: a._id, label: a.fullName })), multiple: true }]),
    ],
    [advisors, isAdvisor]
  );

  const from = filters.from?.[0] ?? '';
  const to = filters.to?.[0] ?? '';
  const setDates = (range) => setFilters({ ...filters, from: range.from ? [range.from] : [], to: range.to ? [range.to] : [] });
  const hasFilters = Boolean(search) || Object.keys(filters).length > 0;
  const clearAll = () => {
    setSearch('');
    setFilters({});
  };

  const onDecided = useCallback(() => {
    const next = triage.nextAfter();
    resetTriageDetails();
    setReloadKey((k) => k + 1);
    if (next) triage.select(next, { replace: true });
  }, [triage]);

  return (
    <TriageLayout
      title={data.term ? `Removals · ${data.term.name}` : 'Removals'}
      search={<SearchBar value={search} onSearch={setSearch} placeholder="Search name or ID" label="Search removal requests by student ID, name or GUC email, course code, or advisor name or email" />}
      filters={{
        defs: filterDefs,
        values: filters,
        onChange: setFilters,
        extra: [
          {
            id: 'dates',
            label: 'Submitted between',
            onClear: () => setDates({ from: '', to: '' }),
            summary: from || to ? `${from ? dayLabel(from) : '…'} – ${to ? dayLabel(to) : '…'}` : '',
            content: (
              <Calendar mode="range" value={{ from, to }} onChange={setDates} />
            ),
          },
        ],
      }}
      activeFilters={new Set(Object.keys(filters).map((k) => (k === "to" ? "from" : k))).size}
      items={data.items}
      loading={!q.ready && !q.error}
      refreshing={q.refreshing}
      error={q.error ? <span>{q.error} <Button size="sm" variant="secondary" onClick={q.retry}>Try again</Button></span> : null}
      openId={triage.openId}
      onOpen={triage.select}
      renderRow={(r) => ({
        title: r.student?.fullName ?? 'Unknown student',
        meta: timeAgo(r.createdAt),
        sub: r.course?.code ?? '',
        pending: isPending(r),
      })}
      onPageSizeChange={setFitSize}
      pager={{ page, total: data.total, pageSize, onChange: setPage }}
      empty={
        hasFilters ? (
          <EmptyState
            icon="search"
            title="No requests match"
            description="Try another search or clear a filter."
            action={
              <Button size="sm" onClick={clearAll}>
                Clear filters
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon="file"
            title="No removal requests yet"
            description={data.term ? `Requests appear here when Advisors ask to remove a mandatory course in ${data.term.name}.` : 'Set a current term to see its requests.'}
          />
        )
      }
    >
      {triage.openId && <RemovalTriage key={`${triage.openId}-${reloadKey}`} id={triage.openId} onDecided={onDecided} />}
    </TriageLayout>
  );
}
