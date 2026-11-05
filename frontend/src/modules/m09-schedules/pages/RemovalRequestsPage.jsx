import { useEffect, useState } from 'react';
import { PageHeader, SearchBar, DataTable, NameCell, StatusBadge, Pagination, EmptyState, Alert, Button } from '../../../components/ui';
import { useUrlFilters } from '../../../hooks';
import { errorMessage } from '../../../api/client';
import { fetchRemovalRequests, formatDate, formatDateTime, reasonTypeLabel } from '../removalRequests';
import '../removal-requests.css';

const FILTER_KEYS = [];

/**
 * MODULE 9 (reqs 65, 66): the Coordinator's list of mandatory-course removal requests.
 *  - 65: every request of the current term, all statuses, newest first
 *  - 66: search by student ID, course code or Advisor name / GUC email
 * Search and page live in the URL (useUrlFilters), so refresh / back / shared links keep them.
 */
export default function RemovalRequestsPage() {
  const { search, setSearch, page, setPage, pageSize, queryString } = useUrlFilters(FILTER_KEYS);
  const [data, setData] = useState({ items: [], total: 0, term: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    fetchRemovalRequests(queryString)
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
  const hasFilters = Boolean(search);
  const clearAll = () => setSearch('');

  return (
    <>
      <PageHeader title="Removal requests" subtitle={subtitle} />

      <div style={{ display: 'flex' }}>
        <SearchBar value={search} onSearch={setSearch} placeholder="Search by student ID, course code, or advisor name or email" />
      </div>

      <div className="m09-rr-filters">
        <span className="m09-rr-count" aria-live="polite">
          {loading ? 'Loading…' : `Showing ${data.items.length} of ${data.total}`}
        </span>
      </div>

      {error && <Alert tone="danger">{error}</Alert>}

      <DataTable
        caption="Mandatory-course removal requests"
        loading={loading}
        rows={data.items}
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
              description="Try another student ID, course code or advisor."
              action={
                <Button size="sm" onClick={clearAll}>
                  Clear search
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
