import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Alert, Badge, Button, DataTable, EmptyState, FilterBar, NameCell, PageHeader, Pagination, SearchBar } from '../../../components/ui';
import { useUrlFilters } from '../../../hooks';
import { useAuth } from '../../../context/AuthContext';
import { errorMessage } from '../../../api/client';
import { fetchExtraHoursRequests } from '../api';
import { DECISIONS, DECISION_TONE, SETTLEMENT_TONE, formatDate, money, settlementOptionLabel } from '../extraHours';

const FILTER_KEYS = ['decision', 'advisor', 'settlementStatus', 'settlementOption'];

/**
 * Extra-hours requests (Module 8).
 * Advisor: the requests I sent, "New request" (req 83, its own step-by-step page).
 * Coordinator: every request (req 84), search by student ID (req 85), filters by Advisor, decision, settlement option
 * and settlement status (req 86). A row opens the request's page (decide: req 87, withdraw: req 96).
 * Search, filters and page live in the URL.
 */
export default function ExtraHoursRequestsPage() {
  const { user } = useAuth();
  const isCoordinator = user?.role === 'coordinator';
  const navigate = useNavigate();
  const { search, setSearch, filters, setFilters, page, setPage, pageSize, queryString } = useUrlFilters(FILTER_KEYS);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    fetchExtraHoursRequests(queryString)
      .then((d) => {
        setData(d);
        setError('');
      })
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  }, [queryString]);

  // Most used first: only the first three show as chips, the rest are under "All filters"
  const filterDefs = useMemo(
    () => [
      { id: 'decision', label: 'Decision', options: DECISIONS, multiple: true },
      ...(isCoordinator ? [{ id: 'advisor', label: 'Advisor', options: (data?.advisors ?? []).map((a) => ({ value: a._id, label: a.fullName })), multiple: true }] : []),
      { id: 'settlementStatus', label: 'Settlement status', options: [{ value: 'none', label: 'Not payable yet' }, ...(data?.settlementStatuses ?? []).map((s) => ({ value: s, label: s }))], multiple: true },
      { id: 'settlementOption', label: 'Settlement option', options: [{ value: 'none', label: 'Not chosen' }, ...(data?.settlementOptions ?? []).map((o) => ({ value: o, label: settlementOptionLabel(o) }))], multiple: true },
    ],
    [isCoordinator, data]
  );

  const filtered = Boolean(search || Object.keys(filters).length);
  const columns = [
    { key: 'reference', header: 'Request', render: (r) => <span className="ot-mono">{r.reference ?? '—'}</span> },
    { key: 'student', header: 'Student', render: (r) => (r.student ? <NameCell name={r.student.fullName} sub={r.student.studentId} /> : '—') },
    ...(isCoordinator ? [{ key: 'advisor', header: 'Advisor', render: (r) => r.advisor?.fullName ?? '—' }] : []),
    { key: 'amount', header: 'Total', align: 'right', render: (r) => `${money(r.amount)} (${r.totalHours} h)` },
    { key: 'decision', header: 'Decision', render: (r) => <Badge tone={DECISION_TONE[r.decision] ?? 'neutral'}>{r.decision}</Badge> },
    {
      key: 'settlement',
      header: 'Settlement',
      render: (r) => (r.settlementStatus ? <Badge tone={SETTLEMENT_TONE[r.settlementStatus] ?? 'neutral'}>{r.settlementStatus}</Badge> : <span className="ot-muted">—</span>),
    },
    { key: 'date', header: 'Sent', render: (r) => formatDate(r.submittedAt) },
    {
      key: 'view',
      header: '',
      align: 'right',
      render: (r) => (
        <Button size="sm" variant={isCoordinator && r.status === 'pending' ? 'secondary' : 'ghost'} as={Link} to={`/extra-hours-requests/${r._id}`} onClick={(e) => e.stopPropagation()}>
          {isCoordinator && r.status === 'pending' ? 'Review' : 'View'}
        </Button>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Extra-hours requests"
        subtitle={isCoordinator ? 'Extra credit hours that advisors ask for.' : 'Extra credit hours you asked for your advising students.'}
        actions={
          !isCoordinator && (
            <Button variant="primary" icon="plus" as={Link} to="/extra-hours-requests/new">
              New request
            </Button>
          )
        }
      />

      {isCoordinator && <SearchBar value={search} onSearch={setSearch} placeholder="Search by student ID, e.g. 58-12876" />}
      <FilterBar filters={filterDefs} values={filters} onChange={setFilters} resultLabel={data ? `${data.total} ${data.total === 1 ? 'request' : 'requests'}` : undefined} />

      {error && <Alert tone="danger" title="Could not load the requests">{error}</Alert>}
      <DataTable
        caption="Extra-hours requests"
        rows={data?.items ?? []}
        columns={columns}
        loading={loading && !data}
        onRowClick={(r) => navigate(`/extra-hours-requests/${r._id}`)}
        empty={
          <EmptyState
            icon="file"
            title={filtered ? 'No requests match' : 'No extra-hours requests yet'}
            description={filtered ? 'Try a different student ID or clear the filters.' : isCoordinator ? 'Requests from advisors appear here.' : 'Ask for extra hours when a course does not fit in a student\'s allowance.'}
            action={
              filtered ? (
                <Button size="sm" variant="ghost" onClick={() => { setSearch(''); setFilters({}); }}>
                  Clear filters
                </Button>
              ) : (
                !isCoordinator && (
                  <Button size="sm" icon="plus" as={Link} to="/extra-hours-requests/new">
                    New request
                  </Button>
                )
              )
            }
          />
        }
      />
      {data && <Pagination page={page} total={data.total} pageSize={pageSize} onChange={setPage} />}
    </>
  );
}
