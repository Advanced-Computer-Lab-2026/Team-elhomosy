import { useEffect, useState } from 'react';
import { PageHeader, DataTable, NameCell, StatusBadge, Pagination, EmptyState, Alert } from '../../../components/ui';
import { useUrlFilters } from '../../../hooks';
import { errorMessage } from '../../../api/client';
import { fetchRemovalRequests, formatDate, formatDateTime, reasonTypeLabel } from '../removalRequests';
import '../removal-requests.css';

const FILTER_KEYS = [];

/**
 * MODULE 9 (req 65): the Coordinator's list of mandatory-course removal requests.
 * Shows every request of the current term, all statuses, newest first. The page lives in the URL (useUrlFilters).
 */
export default function RemovalRequestsPage() {
  const { page, setPage, pageSize, queryString } = useUrlFilters(FILTER_KEYS);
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

  return (
    <>
      <PageHeader title="Removal requests" subtitle={subtitle} />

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
          { key: 'advisor', header: 'Advisor', render: (r) => r.advisor?.fullName ?? <span className="ot-muted">Unknown</span> },
          { key: 'createdAt', header: 'Submitted', render: (r) => <span title={formatDateTime(r.createdAt)}>{formatDate(r.createdAt)}</span> },
          { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
        ]}
        empty={
          <EmptyState
            icon="file"
            title="No removal requests yet"
            description={data.term ? `Requests appear here when Advisors ask to remove a mandatory course in ${data.term.name}.` : 'Set a current term to see its requests.'}
          />
        }
      />

      <Pagination page={page} total={data.total} pageSize={pageSize} onChange={setPage} />
    </>
  );
}
