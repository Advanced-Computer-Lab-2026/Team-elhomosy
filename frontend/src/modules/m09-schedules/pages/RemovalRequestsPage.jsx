import { useCallback, useEffect, useMemo, useState } from 'react';
import { SearchBar, EmptyState, Button, TriageLayout, useTriageSelection, timeAgo, fitPageSize } from '../../../components/ui';
import { useUrlFilters } from '../../../hooks';
import { errorMessage } from '../../../api/client';
import { useAuth } from '../../../context/AuthContext';
import '../../m05-advisors/slot-changes.css';
import RemovalTriage from '../components/RemovalTriage';
import { fetchRemovalRequests, fetchRemovalFilterOptions, reasonTypeLabel, REASON_TYPE_LABELS, REMOVAL_STATUSES } from '../removalRequests';
import '../removal-requests.css';

const dayLabel = (d) => new Date(`${d}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const FILTER_KEYS = ['advisor', 'status', 'reasonType', 'from', 'to'];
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
 *  - 65: every request of the current term, all statuses, newest first (an Advisor sees the ones they made)
 *  - 66: search by student ID, course code or Advisor name / GUC email
 *  - 67: filter by Advisor, status, reason type and submission date range
 *  - 68-69: the open request on the right (RemovalTriage), decided by the Coordinator with a required reply
 * Search, filters, page and the open request (?open=) live in the URL.
 */
export default function RemovalRequestsPage() {
  const isAdvisor = useAuth().user?.role === 'advisor';
  const [fitSize, setFitSize] = useState(fitPageSize);
  const { search, setSearch, filters, setFilters, page, setPage, pageSize, queryString } = useUrlFilters(FILTER_KEYS, { pageSize: fitSize });
  const [data, setData] = useState({ items: [], total: 0, term: null });
  const [advisors, setAdvisors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const triage = useTriageSelection(data.items, { isPending });

  useEffect(() => {
    let cancelled = false;
    if (isAdvisor) return undefined; // the Advisor filter is the Coordinator's
    fetchRemovalFilterOptions()
      .then((res) => !cancelled && setAdvisors(res.advisors))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isAdvisor]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    fetchRemovalRequests(apiQuery(queryString))
      .then((res) => !cancelled && setData(res))
      .catch((err) => !cancelled && setError(errorMessage(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [queryString, reloadKey]);

  const filterDefs = useMemo(
    () => [
      { id: 'status', label: 'Status', options: REMOVAL_STATUSES, multiple: true },
      ...(isAdvisor ? [] : [{ id: 'advisor', label: 'Advisor', options: advisors.map((a) => ({ value: a._id, label: a.fullName })), multiple: true }]),
      { id: 'reasonType', label: 'Reason type', options: Object.entries(REASON_TYPE_LABELS).map(([value, label]) => ({ value, label })), multiple: true },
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
    setReloadKey((k) => k + 1);
    if (next) triage.select(next, { replace: true });
  }, [triage]);

  return (
    <TriageLayout
      title={data.term ? `Removals · ${data.term.name}` : 'Removals'}
      search={<SearchBar value={search} onSearch={setSearch} placeholder="Search" />}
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
              <div className="ot-filterdlg__dates">
                <label>
                  From
                  <input type="date" value={from} max={to || undefined} onChange={(e) => setDates({ from: e.target.value, to })} />
                </label>
                <label>
                  To
                  <input type="date" value={to} min={from || undefined} onChange={(e) => setDates({ from, to: e.target.value })} />
                </label>
              </div>
            ),
          },
        ],
      }}
      activeFilters={new Set(Object.keys(filters).map((k) => (k === "to" ? "from" : k))).size}
      items={data.items}
      loading={loading}
      error={error}
      openId={triage.openId}
      onOpen={triage.select}
      renderRow={(r) => ({
        title: r.student?.fullName ?? 'Unknown student',
        meta: timeAgo(r.createdAt),
        sub: `${r.course?.code ?? ''} · ${reasonTypeLabel(r.reasonType)}${isAdvisor ? '' : ` · ${r.advisor?.fullName ?? ''}`}`,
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
