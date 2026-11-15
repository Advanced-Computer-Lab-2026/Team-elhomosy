import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardHeader, Pagination, Alert, Button } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { fetchActivityHistory, downloadActivityHistory } from '../api';
import ExportButton from './ExportButton';
import ActivityHistoryTable from './ActivityHistoryTable';
import '../activity.css';

const PAGE_SIZE = 10;

/**
 * MODULE 1 (reqs 123, 126): one advising student's schedule processing / reopening history, as a card for their details page.
 * Only the Coordinator and the Administrator may see the history (the API refuses everyone else), so the details
 * page renders this card for those two roles only:
 *   {['coordinator', 'admin'].includes(role) && isAdvising && <StudentActivityHistory studentId={student._id} />}
 */
export default function StudentActivityHistory({ studentId }) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    const q = new URLSearchParams({ student: studentId, page: String(page), limit: String(PAGE_SIZE) });
    fetchActivityHistory(q.toString())
      .then((res) => !cancelled && setData(res))
      .catch((err) => !cancelled && setError(errorMessage(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [studentId, page]);

  return (
    <Card>
      <CardHeader
        title="Schedule activity history"
        icon="clock"
        action={
          <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
            <ExportButton
              size="sm"
              onExport={() => downloadActivityHistory(new URLSearchParams({ student: studentId }).toString())}
              disabled={loading || data.total === 0}
            />
            <Button size="sm" variant="ghost" as={Link} to="/activity-history">
              All activity
            </Button>
          </div>
        }
      />
      {error && <Alert tone="danger">{error}</Alert>}
      <ActivityHistoryTable rows={data.items} loading={loading} showStudent={false} />
      {data.total > PAGE_SIZE && <Pagination page={page} total={data.total} pageSize={PAGE_SIZE} onChange={setPage} />}
    </Card>
  );
}
