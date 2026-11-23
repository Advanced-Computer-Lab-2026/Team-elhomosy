import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { PageHeader, SearchBar, FilterBar, DataTable, NameCell, StatusBadge, Pagination, EmptyState, Alert, Button, Badge } from '../../../components/ui';
import { useUrlFilters } from '../../../hooks';
import { useAuth } from '../../../context/AuthContext';
import { errorMessage } from '../../../api/client';
import { fetchAdvisingSchedules, fetchAdvisingFilterOptions, scheduleStatusLabel, SCHEDULE_STATUS_LABELS } from '../advisingSchedules';
import { formatDate, formatDateTime, majorLabel } from '../removalRequests';

const FILTER_KEYS = ['status', 'advisor', 'major'];
const MAJOR_OPTIONS = ['CS', 'DMET', 'UNDECLARED'].map((m) => ({ value: m, label: majorLabel(m) }));
const STATUS_OPTIONS = Object.entries(SCHEDULE_STATUS_LABELS).map(([value, label]) => ({ value, label }));

/**
 * MODULE 9 (reqs 79-82): the current term's advising schedules.
 * An Advisor sees their own advising students' schedules; the Coordinator sees every one (and gets the Advisor chip).
 * Search by student ID, name or GUC email; filter by status, Advisor and major. A row opens the schedule, where its
 * validation issues (79) and the Ready (80), Process (81) and Reopen (82) actions are.
 * Search, filters and page live in the URL (useUrlFilters).
 */
export default function AdvisingSchedulesPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const isCoordinator = user?.role === 'coordinator';
  const { search, setSearch, filters, setFilters, page, setPage, pageSize, queryString } = useUrlFilters(FILTER_KEYS);
  const [data, setData] = useState({ items: [], total: 0, term: null });
  const [advisors, setAdvisors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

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

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    fetchAdvisingSchedules(queryString)
      .then((res) => !cancelled && setData(res))
      .catch((err) => !cancelled && setError(errorMessage(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [queryString]);

  const filterDefs = useMemo(
    () => [
      { id: 'status', label: 'Status', options: STATUS_OPTIONS, multiple: true },
      ...(isCoordinator
        ? [{ id: 'advisor', label: 'Advisor', options: [{ value: 'none', label: 'Unassigned' }, ...advisors.map((a) => ({ value: a._id, label: a.fullName }))], multiple: true }]
        : []),
      { id: 'major', label: 'Major', options: MAJOR_OPTIONS, multiple: true },
    ],
    [isCoordinator, advisors]
  );

  const hasFilters = Boolean(search) || Object.keys(filters).length > 0;
  const clearAll = () => {
    setSearch('');
    setFilters({});
  };
  const termName = data.term?.name;
  const subtitle = isCoordinator
    ? `Every advising student's schedule${termName ? ` for ${termName}` : ''}.`
    : `Your advising students' schedules${termName ? ` for ${termName}` : ''}.`;

  return (
    <>
      <PageHeader title="Advising schedules" subtitle={subtitle} />

      {/* search and the Filters button on one row */}
      <div className="ot-searchrow">
        <SearchBar value={search} onSearch={setSearch} placeholder="Search by student ID (e.g. 64-12345), full name or GUC email" />
        <FilterBar
          filters={filterDefs}
          values={filters}
          onChange={setFilters}
          resultLabel={loading ? 'Loading…' : `Showing ${data.items.length} of ${data.total}`}
        />
      </div>

      {error && <Alert tone="danger">{error}</Alert>}

      <DataTable
        caption="Advising schedules"
        loading={loading}
        rows={data.items}
        // pass the list's search / filters / page along, so the details page's breadcrumb comes back to the same results
        onRowClick={(r) => navigate(`/advising-schedules/${r._id}`, { state: { listSearch: location.search } })}
        columns={[
          { key: 'student', header: 'Student', render: (r) => <NameCell name={r.student?.fullName ?? 'Unknown student'} sub={r.student?.studentId} /> },
          {
            key: 'program',
            header: 'Major · Semester',
            render: (r) => (r.student ? `${majorLabel(r.student.major)} · ${r.student.currentSemester}` : '—'),
          },
          ...(isCoordinator
            ? [{ key: 'advisor', header: 'Advisor', render: (r) => r.advisor?.fullName ?? <Badge tone="warning">Unassigned</Badge> }]
            : []),
          { key: 'status', header: 'Status', render: (r) => <StatusBadge status={scheduleStatusLabel(r.status)} /> },
          { key: 'version', header: 'Version', align: 'right', render: (r) => r.version },
          { key: 'courses', header: 'Courses', render: (r) => `${r.courseCount} · ${r.creditHours} h` },
          { key: 'updatedAt', header: 'Updated', render: (r) => <span title={formatDateTime(r.updatedAt)}>{formatDate(r.updatedAt)}</span> },
        ]}
        empty={
          <EmptyState
            icon="calendar"
            title={hasFilters ? 'No schedules match' : 'No advising schedules yet'}
            description={
              hasFilters
                ? 'Try another search or clear a filter.'
                : isCoordinator
                  ? 'Advising schedules appear here once a draft is created for the current term.'
                  : "Your advising students' schedules appear here once a draft is created for them."
            }
            action={
              hasFilters ? (
                <Button size="sm" onClick={clearAll}>
                  Clear filters
                </Button>
              ) : null
            }
          />
        }
      />

      <Pagination page={page} total={data.total} pageSize={pageSize} onChange={setPage} />
    </>
  );
}
