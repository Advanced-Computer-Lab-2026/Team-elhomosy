import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Calendar, EmptyState, FilterBar, PageHeader, Pagination, SearchBar, useFitRows } from '../../../components/ui';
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
  const { search, setSearch, filters, setFilters, page, setPage, queryString: urlQuery } = useUrlFilters(FILTER_KEYS);
  const [data, setData] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // rows per page = the whole rows that fit in the space left on the screen (the server is asked for that many)
  const fit = useFitRows({ rowHeight: 56, watch: loading, page, onPage: setPage });
  const queryString = useMemo(() => {
    const q = new URLSearchParams(urlQuery);
    q.set('limit', String(fit.size));
    return q.toString();
  }, [urlQuery, fit.size]);

  useEffect(() => {
    if (!fit.ready) return undefined; // the page size is not known before the first measure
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
  }, [queryString, fit.ready]);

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
        title="Activity History"
        subtitle="Every time an advising student's schedule was processed or reopened, recorded automatically."
        actions={<ExportButton onExport={() => downloadActivityHistory(withDayBounds(queryString))} disabled={loading || data.total === 0} />}
      />

      {/* search and the Filters button on one row */}
      <div className="ot-searchrow">
        <SearchBar value={search} onSearch={setSearch} placeholder="Search by ID, Staff Name, Email" label="Search by student ID, staff name or GUC email" />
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
                  <Calendar mode="range" value={{ from, to }} onChange={setDates} />
                ),
              },
            ]}
          />
        </div>
      </div>

      {error && <Alert tone="danger">{error}</Alert>}

      <div className="ot-fit" ref={fit.ref}>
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

      </div>
      <div className="ot-fit-foot">
        <Pagination inline page={page} total={data.total} pageSize={fit.size} onChange={setPage} label="Activity history pages" />
      </div>
    </>
  );
}
