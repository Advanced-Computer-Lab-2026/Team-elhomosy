import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { PageHeader, SearchBar, FilterBar, DataTable, NameCell, StatusBadge, Pagination, EmptyState, Button, Alert, Tag, TextField } from '../../../components/ui';
import { useUrlFilters } from '../../../hooks';
import { useAuth } from '../../../context/AuthContext';
import { errorMessage } from '../../../api/client';
import { fetchSlotChangeRequests, fetchSlotChangeFilterOptions } from '../api';
import { SLOT_CHANGE_STATUS_LABELS, formatDate, formatDateTime, slotStatusLabel, slotTypeLabel } from '../utils';
import '../slot-changes.css';

const FILTER_KEYS = ['status', 'advisor', 'course', 'from', 'to'];
const toOptions = (labels) => Object.entries(labels).map(([value, label]) => ({ value, label }));

/** The URL keeps plain dates (YYYY-MM-DD); the API gets the start / end of those LOCAL days, so "to" is inclusive. */
function apiQuery(queryString) {
  const p = new URLSearchParams(queryString);
  const from = p.get('from');
  const to = p.get('to');
  if (from) p.set('from', new Date(`${from}T00:00:00`).toISOString());
  if (to) p.set('to', new Date(`${to}T23:59:59.999`).toISOString());
  return p.toString();
}

/**
 * MODULE 5 (reqs 43, 44, 45): advising students' slot-change requests, for Advisors and the Coordinator.
 *  - 43: an Advisor sees the requests of their CURRENT advising students; the Coordinator sees all of them
 *  - 44: search by student ID, student name or course code
 *  - 45: filter by status, Advisor (Coordinator only: an Advisor only has their own students), course and
 *        submission date range. Filters combine and clear.
 *  - 46: a row opens the request's details
 * Search, filters and page live in the URL (useUrlFilters), so refresh / back / shared links keep them.
 */
export default function SlotChangeRequestsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const isCoordinator = user?.role === 'coordinator';
  const { search, setSearch, filters, setFilters, page, setPage, pageSize, queryString } = useUrlFilters(FILTER_KEYS);
  const [data, setData] = useState({ items: [], total: 0 });
  const [options, setOptions] = useState({ courses: [], advisors: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    fetchSlotChangeFilterOptions()
      .then((res) => !cancelled && setOptions(res))
      .catch(() => {}); // the status filter and search still work
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    fetchSlotChangeRequests(apiQuery(queryString))
      .then((res) => !cancelled && setData(res))
      .catch((err) => !cancelled && setError(errorMessage(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [queryString]);

  const filterDefs = useMemo(
    () => [
      { id: 'status', label: 'Status', options: toOptions(SLOT_CHANGE_STATUS_LABELS), multiple: true },
      ...(isCoordinator
        ? [{ id: 'advisor', label: 'Advisor', options: [{ value: 'none', label: 'Unassigned' }, ...options.advisors.map((a) => ({ value: a._id, label: a.fullName }))], multiple: true }]
        : []),
      { id: 'course', label: 'Course', options: options.courses.map((c) => ({ value: c._id, label: `${c.code} · ${c.name}` })), multiple: true },
    ],
    [isCoordinator, options]
  );

  const from = filters.from?.[0] ?? '';
  const to = filters.to?.[0] ?? '';
  const setDate = (key) => (e) => setFilters({ ...filters, [key]: e.target.value ? [e.target.value] : [] });
  const hasFilters = Boolean(search) || Object.keys(filters).length > 0;
  const clearAll = () => {
    setSearch('');
    setFilters({});
  };

  return (
    <>
      <PageHeader
        title="Slot-change requests"
        subtitle={
          isCoordinator
            ? "Every advising student's requests to change a lecture, tutorial or lab group."
            : "Your advising students' requests to change a lecture, tutorial or lab group."
        }
      />

      <div style={{ display: 'flex' }}>
        <SearchBar value={search} onSearch={setSearch} placeholder="Search by student ID (e.g. 64-12345), student name or course code" />
      </div>

      <div className="m05-scr-filters">
        <FilterBar filters={filterDefs} values={filters} onChange={setFilters} resultLabel={loading ? 'Loading…' : `Showing ${data.items.length} of ${data.total}`} />
        <div className="m05-scr-dates" role="group" aria-label="Submission date">
          <span className="m05-scr-dates__label">Submitted</span>
          <TextField aria-label="Submitted from" type="date" value={from} max={to || undefined} onChange={setDate('from')} />
          <span className="ot-muted">–</span>
          <TextField aria-label="Submitted to" type="date" value={to} min={from || undefined} onChange={setDate('to')} />
        </div>
      </div>

      {error && <Alert tone="danger">{error}</Alert>}

      <DataTable
        caption="Slot-change requests"
        loading={loading}
        rows={data.items}
        // pass the list's search / filters along, so the details page's breadcrumb comes back to the same results
        onRowClick={(r) => navigate(`/slot-change-requests/${r._id}`, { state: { listSearch: location.search } })}
        columns={[
          { key: 'student', header: 'Student', render: (r) => <NameCell name={r.student?.fullName ?? 'Unknown student'} sub={r.student?.studentId} /> },
          {
            key: 'course',
            header: 'Course',
            render: (r) => (
              <span className="m05-scr-course">
                <span className="ot-mono">{r.course?.code}</span>
                <span className="ot-muted">{r.course?.name}</span>
              </span>
            ),
          },
          {
            key: 'slot',
            header: 'Slot to change',
            render: (r) => (
              <Tag>
                {slotTypeLabel(r.slotType)}
                {r.currentGroup?.groupNumber ? ` ${r.currentGroup.groupNumber}` : ''}
              </Tag>
            ),
          },
          ...(isCoordinator ? [{ key: 'advisor', header: 'Advisor', render: (r) => r.advisor?.fullName ?? <span className="ot-muted">Unassigned</span> }] : []),
          { key: 'status', header: 'Status', render: (r) => <StatusBadge status={slotStatusLabel(r.status)} /> },
          { key: 'createdAt', header: 'Submitted', render: (r) => <span title={formatDateTime(r.createdAt)}>{formatDate(r.createdAt)}</span> },
        ]}
        empty={
          <EmptyState
            icon="swap"
            title={hasFilters ? 'No requests match' : 'No slot-change requests yet'}
            description={
              hasFilters
                ? 'Try another search or clear a filter.'
                : isCoordinator
                  ? 'Requests appear here when advising students ask to change a lecture, tutorial or lab group.'
                  : 'Requests from your advising students appear here.'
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
