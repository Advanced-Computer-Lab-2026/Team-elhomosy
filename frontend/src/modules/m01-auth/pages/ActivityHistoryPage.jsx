import { useEffect, useMemo, useState } from 'react';
import { PageHeader, SearchBar, FilterBar, Pagination, EmptyState, Button, Alert } from '../../../components/ui';
import { useUrlFilters } from '../../../hooks';
import { errorMessage } from '../../../api/client';
import '../../m05-advisors/slot-changes.css';
import { fetchActivityHistory, downloadActivityHistory } from '../api';
import ExportButton from '../components/ExportButton';
import ActivityHistoryTable from '../components/ActivityHistoryTable';
import { ACTION_LABELS, withDayBounds } from '../activity';
import '../activity.css';

const FILTER_KEYS = ['action', 'from', 'to'];
const ACTION_FILTER = { id: 'action', label: 'Action', options: Object.entries(ACTION_LABELS).map(([value, label]) => ({ value, label })), multiple: true };

/**
 * MODULE 1 (Sprint 2, reqs 123, 124, 125, 126): the global schedule activity history, for the Coordinator and the Administrator.
 *  - 123: every advising student's automatically recorded processing / reopening actions, newest first
 *  - 124: filter by action type and by date range (filters combine and clear)
 *  - 125: search by student ID or by the staff member's name or GUC email
 *  - 126: export what is displayed (same search and filters, every page) as a CSV file
 * Search, filters and page live in the URL (useUrlFilters), so refresh, back and shared links keep them.
 * A single student's history is shown on their details page (StudentActivityHistory).
 */

const dayLabel = (d) => new Date(`${d}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

export default function ActivityHistoryPage() {
  const { search, setSearch, filters, setFilters, page, setPage, pageSize, queryString } = useUrlFilters(FILTER_KEYS);
  const [data, setData] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    fetchActivityHistory(withDayBounds(queryString))
      .then((res) => !cancelled && setData(res))
      .catch((err) => !cancelled && setError(errorMessage(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [queryString]);

  const filterDefs = useMemo(() => [ACTION_FILTER], []);
  const from = filters.from?.[0] ?? '';
  const to = filters.to?.[0] ?? '';
  const setDates = (range) => setFilters({ ...filters, from: range.from ? [range.from] : [], to: range.to ? [range.to] : [] });
  const hasFilters = Boolean(search) || Object.keys(filters).length > 0;
  const clearAll = () => {
    setSearch('');
    setFilters({});
  };

  return (
    <>
      <PageHeader
        title="Activity history"
        subtitle="Every time an advising student's schedule was processed or reopened, recorded automatically."
        actions={<ExportButton onExport={() => downloadActivityHistory(withDayBounds(queryString))} disabled={loading || data.total === 0} />}
      />

      <div style={{ display: 'flex' }}>
        <SearchBar value={search} onSearch={setSearch} placeholder="Search by student ID (e.g. 58-10231), staff name or GUC email" />
      </div>

      <div className="m05-scr-filters">
        <FilterBar
          filters={filterDefs}
          values={filters}
          onChange={setFilters}
          extra={[
            {
              id: 'dates',
              label: 'Date',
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
          ]}
        />
      </div>

      {error && <Alert tone="danger">{error}</Alert>}

      <ActivityHistoryTable
        rows={data.items}
        loading={loading}
        empty={
          hasFilters ? (
            <EmptyState
              icon="clock"
              title="No activity matches"
              description="Try another search or clear a filter."
              action={
                <Button size="sm" onClick={clearAll}>
                  Clear filters
                </Button>
              }
            />
          ) : undefined
        }
      />

      <Pagination page={page} total={data.total} pageSize={pageSize} onChange={setPage} />
    </>
  );
}
