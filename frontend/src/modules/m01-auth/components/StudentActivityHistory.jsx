import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardHeader, Pagination, Alert, Button, EmptyState, Spinner, StatusBadge } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { fetchActivityHistory, downloadActivityHistory } from '../api';
import ExportButton from './ExportButton';
import ActivityHistoryTable from './ActivityHistoryTable';
import { ACTION_LABELS, ROLE_LABELS, formatDateTime } from '../activity';
import '../activity.css';

const PAGE_SIZE = 10;

/**
 * MODULE 1 (reqs 123, 126): one advising student's schedule processing / reopening history, as a card for their details page.
 * Only the Coordinator and the Administrator may see the history (the API refuses everyone else), so the details
 * page renders this card for those two roles only:
 *   {['coordinator', 'admin'].includes(role) && isAdvising && <StudentActivityHistory studentId={student._id} />}
 * compact: no card and no table, a short list (for a side panel): when, the action and version, who did it and the
 * reopening reason, with Export CSV and All activity at the bottom.
 */
export default function StudentActivityHistory({ studentId, compact = false }) {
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

  if (compact) {
    return (
      <div className="m01-act-compact">
        {error && <Alert tone="danger">{error}</Alert>}
        {loading ? (
          <Spinner />
        ) : data.items.length === 0 ? (
          <EmptyState icon="clock" title="No activity yet" description="Entries are recorded automatically when the schedule is processed or reopened." />
        ) : (
          <ol className="m01-act-list">
            {data.items.map((e) => (
              <li key={e._id}>
                <span className="m01-act-list__top">
                  <StatusBadge status={ACTION_LABELS[e.action] ?? e.action} />
                  <span className="ot-mono">v{e.scheduleVersion}</span>
                  <span className="m01-act-list__when">{formatDateTime(e.createdAt)}</span>
                </span>
                <span className="m01-act-list__who">
                  {e.staff.fullName} · {ROLE_LABELS[e.staff.role] ?? e.staff.role}
                </span>
                {e.reason && <span className="m01-act-reason">"{e.reason}"</span>}
              </li>
            ))}
          </ol>
        )}
        {data.total > PAGE_SIZE && <Pagination page={page} total={data.total} pageSize={PAGE_SIZE} onChange={setPage} />}
        <div className="m01-act-compact__foot">
          <ExportButton
            size="sm"
            onExport={() => downloadActivityHistory(new URLSearchParams({ student: studentId }).toString())}
            disabled={loading || data.total === 0}
          />
          <Button size="sm" variant="ghost" as={Link} to="/activity-history" iconRight="arrowRight">
            All activity
          </Button>
        </div>
      </div>
    );
  }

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
      {<Pagination page={page} total={data.total} pageSize={PAGE_SIZE} onChange={setPage} />}
    </Card>
  );
}
