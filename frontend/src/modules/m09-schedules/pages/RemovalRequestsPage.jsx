import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { PageHeader, SearchBar, FilterBar, DataTable, NameCell, StatusBadge, Pagination, EmptyState, Alert, Button } from '../../../components/ui';
import { useUrlFilters } from '../../../hooks';
import { errorMessage } from '../../../api/client';
import { useAuth } from '../../../context/AuthContext';
// Module 5's "Submitted" date-range chip, reused as is (its .m05-drp styles live in slot-changes.css).
import DateRangeFilter from '../../m05-advisors/components/DateRangeFilter';
import '../../m05-advisors/slot-changes.css';
import {
  fetchRemovalRequests,
  fetchRemovalFilterOptions,
  formatDate,
  formatDateTime,
  reasonTypeLabel,
  REASON_TYPE_LABELS,
  REMOVAL_STATUSES,
} from '../removalRequests';
import '../removal-requests.css';

const FILTER_KEYS = ['advisor', 'status', 'reasonType', 'from', 'to'];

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
 * MODULE 9 (reqs 65, 66, 67): the Coordinator's list of mandatory-course removal requests.
 *  - 65: every request of the current term, all statuses, newest first
 *  - 66: search by student ID, course code or Advisor name / GUC email
 *  - 67: filter by Advisor, status, reason type and submission date range. Filters and search combine.
 *  - 68: a row opens the request's details
 * Search, filters and page live in the URL (useUrlFilters), so refresh / back / shared links keep them.
 */
export default function RemovalRequestsPage() {
  const navigate = useNavigate();
  // An Advisor sees the removal requests they made (their Requests inbox); the Coordinator sees and decides all.
  const isAdvisor = useAuth().user?.role === 'advisor';
  const location = useLocation();
  const { search, setSearch, filters, setFilters, page, setPage, pageSize, queryString } = useUrlFilters(FILTER_KEYS);
  const [data, setData] = useState({ items: [], total: 0, term: null });
  const [advisors, setAdvisors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    if (isAdvisor) return undefined; // the Advisor filter is the Coordinator's
    fetchRemovalFilterOptions()
      .then((res) => !cancelled && setAdvisors(res.advisors))
      .catch(() => {}); // search and the other filters still work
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
  }, [queryString]);

  const subtitle = data.term
    ? `Mandatory-course removal requests for ${data.term.name}.`
    : loading
      ? 'Mandatory-course removal requests for the current term.'
      : 'No academic term is set as current.';
  const filterDefs = useMemo(
    () => [
      ...(isAdvisor ? [] : [{ id: 'advisor', label: 'Advisor', options: advisors.map((a) => ({ value: a._id, label: a.fullName })), multiple: true }]),
      { id: 'status', label: 'Status', options: REMOVAL_STATUSES, multiple: true },
      { id: 'reasonType', label: 'Reason type', options: Object.entries(REASON_TYPE_LABELS).map(([value, label]) => ({ value, label })), multiple: true },
    ],
    [advisors, isAdvisor]
  );

  const from = filters.from?.[0] ?? '';
  const to = filters.to?.[0] ?? '';
  const setDates = (range) => setFilters({ ...filters, from: range.from ? [range.from] : [], to: range.to ? [range.to] : [] });
  const anyFilter = Object.keys(filters).length > 0; // a chip or the date range is active
  const hasFilters = Boolean(search) || anyFilter;
  const clearAll = () => {
    setSearch('');
    setFilters({});
  };

  return (
    <>
      <PageHeader title="Removal requests" subtitle={subtitle} />

      <div style={{ display: 'flex' }}>
        <SearchBar value={search} onSearch={setSearch} placeholder="Search by student ID, course code, or advisor name or email" />
      </div>

      {/* The option chips, the Submitted date chip, Clear all and the result count share one row.
          FilterBar's own "Clear all" is hidden (removal-requests.css) and drawn here instead, so it comes after
          the Submitted chip and also shows when only a date range is set. Like FilterBar's, it keeps the search. */}
      <div className="m09-rr-filters">
        <FilterBar filters={filterDefs} values={filters} onChange={setFilters} />
        <DateRangeFilter label="Submitted" value={{ from, to }} onChange={setDates} />
        {anyFilter && (
          <button type="button" className="ot-filterbar__clear m09-rr-clear" onClick={() => setFilters({})}>
            Clear all
          </button>
        )}
        <span className="m09-rr-count" aria-live="polite">
          {loading ? 'Loading…' : `Showing ${data.items.length} of ${data.total}`}
        </span>
      </div>

      {error && <Alert tone="danger">{error}</Alert>}

      <DataTable
        caption="Mandatory-course removal requests"
        loading={loading}
        rows={data.items}
        // pass the list's search / filters / page along, so the details page's breadcrumb comes back to the same results
        onRowClick={(r) => navigate(`/removal-requests/${r._id}`, { state: { listSearch: location.search } })}
        columns={[
          { key: 'student', header: 'Student', render: (r) => <NameCell name={r.student?.fullName ?? 'Unknown student'} sub={r.student?.studentId} /> },
          {
            key: 'course',
            header: 'Course',
            render: (r) => (
              <span className="m09-rr-course">
                <span className="ot-mono">{r.course?.code}</span>
                <span className="ot-muted">{r.course?.name ?? 'Not in the catalogue'}</span>
              </span>
            ),
          },
          { key: 'reasonType', header: 'Reason type', render: (r) => reasonTypeLabel(r.reasonType) },
          { key: 'advisor', header: 'Advisor', render: (r) => (r.advisor ? <NameCell name={r.advisor.fullName} sub={r.advisor.email} /> : <span className="ot-muted">Unknown</span>) },
          { key: 'createdAt', header: 'Submitted', render: (r) => <span title={formatDateTime(r.createdAt)}>{formatDate(r.createdAt)}</span> },
          { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
        ]}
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
      />

      <Pagination page={page} total={data.total} pageSize={pageSize} onChange={setPage} />
    </>
  );
}
