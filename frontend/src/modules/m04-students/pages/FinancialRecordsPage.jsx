import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import api, { errorMessage } from '../../../api/client';
import { Alert, Button, Calendar, DataTable, EmptyState, FilterBar, NameCell, PageHeader, Pagination, SearchBar, StatusBadge, Switch } from '../../../components/ui';
import { useUrlFilters } from '../../../hooks';
import { FINANCIAL_STATUS_LABELS } from '../../m03-profile/labels';
import { downloadFinancialRecords } from '../../m01-auth/api';
import ExportButton from '../../m01-auth/components/ExportButton';
import FinancialRecordPanel from '../components/FinancialRecordPanel';
import '../financial-records.css';

const FILTER_KEYS = ['settlementOption', 'status', 'date'];
const money = (n) => `EGP ${Number(n ?? 0).toLocaleString('en-US')}`;

const FILTERS = [
  {
    id: 'settlementOption',
    label: 'Settlement option',
    multiple: true,
    options: [
      { value: 'pay_now', label: 'Immediate payment' },
      { value: 'next_installment', label: 'Deferred to next installment' },
    ],
  },
  { id: 'status', label: 'Status', multiple: true, options: Object.entries(FINANCIAL_STATUS_LABELS).map(([value, label]) => ({ value, label })) },
];

// Failed and cancelled payment attempts are hidden unless asked for, so each charge shows once (its live record).
const MAIN_STATUSES = ['paid', 'outstanding', 'refunded'];

// Three columns, so the table fits next to the record panel without scrolling sideways.
const COLUMNS = [
  {
    key: 'student',
    header: 'Record',
    render: (r) => (
      <NameCell
        name={r.student?.fullName ?? 'Unknown student'}
        // the settlement, reference and date are in the record panel on the right (req 101), not repeated here
        sub={[r.student?.student?.studentId, r.request?.reference].filter(Boolean).join(' · ')}
      />
    ),
  },
  { key: 'amount', header: 'Amount', align: 'right', render: (r) => <b className="m04-fin-nowrap">{money(r.amount)}</b> },
  { key: 'status', header: 'Status', render: (r) => <span className="m04-fin-nowrap"><StatusBadge status={FINANCIAL_STATUS_LABELS[r.status] ?? r.status} /></span> },
];

/**
 * MODULE 4 (reqs 98-102) + Module 1's export (req 127) on one page: every extra-hours payment and deferred charge.
 *  - 98-100: list, search (student ID, request ID, PAY- / DEF- reference) and filters (settlement option, status, date)
 *  - 101: the open record's details next to the list; 102: refund or cancel it there
 *  - 127: "Export N records (CSV)" downloads exactly the records the search and filters match (every page)
 * Failed and cancelled attempts are hidden by default (switch "Show failed & cancelled attempts", ?attempts=all);
 * choosing a Status filter shows exactly those statuses. The export always holds what the table shows.
 * Search, filters, page and the open record (?open=) live in the URL, so a notification can link to
 * /financial-records?search=64-12345 (req 120).
 */
export default function FinancialRecordsPage() {
  const [params, setParams] = useSearchParams();
  const openId = params.get('open');
  const { search, setSearch, filters, setFilters, page, setPage, pageSize, queryString } = useUrlFilters(FILTER_KEYS);
  const [data, setData] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const showAttempts = params.get('attempts') === 'all';
  // What the table and the export ask for: the chosen statuses, or only the live records by default
  const listQuery = useMemo(() => {
    const q = new URLSearchParams(queryString);
    if (!q.get('status') && !showAttempts) q.set('status', MAIN_STATUSES.join(','));
    return q.toString();
  }, [queryString, showAttempts]);
  const setShowAttempts = (on) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (on) next.set('attempts', 'all');
        else next.delete('attempts');
        next.delete('page');
        return next;
      },
      { replace: true }
    );

  useEffect(() => {
    let alive = true;
    setLoading(true);
    api
      .get(`/students/financial-records?${listQuery}`)
      .then(({ data: res }) => {
        if (!alive) return;
        setData(res);
        setError('');
      })
      .catch((err) => alive && setError(errorMessage(err)))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [listQuery, reloadKey]);

  const open = (id, replace = false) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (id) next.set('open', id);
        else next.delete('open');
        return next;
      },
      { replace }
    );

  // Open the first record when none is open, so the panel is never empty while there are records.
  const firstId = data.items[0]?._id;
  useEffect(() => {
    if (!openId && firstId) open(firstId, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId, firstId]);

  const selected = useMemo(() => data.items.find((r) => r._id === openId) ?? null, [data.items, openId]);
  // A record opened by link that is not on this page of the list: load it on its own.
  const [linked, setLinked] = useState(null);
  useEffect(() => {
    if (!openId || selected || loading) return undefined;
    let alive = true;
    api
      .get(`/students/financial-records/${openId}`)
      .then(({ data: res }) => alive && setLinked(res.record))
      .catch(() => alive && setLinked(null));
    return () => {
      alive = false;
    };
  }, [openId, selected, loading, reloadKey]);

  const date = filters.date?.[0] ?? '';
  const hasFilters = Boolean(search) || Object.keys(filters).length > 0;
  const clearAll = () => {
    setSearch('');
    setFilters({});
  };

  return (
    <>
      <PageHeader
        title="Financial records"
        subtitle="Every extra-hours payment and deferred charge. Refunds and cancellations happen here."
        actions={
          <ExportButton
            label={loading ? 'Export CSV' : `Export ${data.total} ${data.total === 1 ? 'record' : 'records'} (CSV)`}
            onExport={() => downloadFinancialRecords(listQuery)}
            disabled={loading || data.total === 0}
          />
        }
      />

      <div className="m04-fin-tools">
        {/* search and the Filters button on one row */}
        <div className="ot-searchrow">
          <SearchBar value={search} onSearch={setSearch} placeholder="Search by ID or reference" label="Search by student ID, request ID, or a PAY- or DEF- reference" />
          <FilterBar
            filters={FILTERS}
            values={filters}
            onChange={setFilters}
            extra={[
              {
                id: 'date',
                label: 'Date',
                summary: date ? new Date(`${date}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '',
                content: (
                  <Calendar value={date} onChange={(v) => setFilters({ ...filters, date: v ? [v] : [] })} />
                ),
              },
            ]}
          />
          {/* changes what the whole list shows (hidden by default), so it stays visible, not inside Filters */}
          <span
            className="m04-fin-attempts"
            title={filters.status ? 'The Status filter decides which records show' : undefined}
          >
            <Switch label="Show failed & cancelled attempts" checked={showAttempts && !filters.status} onChange={setShowAttempts} disabled={Boolean(filters.status)} />
          </span>
        </div>
      </div>

      {error && <Alert tone="danger">{error}</Alert>}

      <div className="m04-fin">
        <div className="m04-fin__list">
          <DataTable
            caption="Financial records"
            columns={COLUMNS}
            rows={data.items}
            loading={loading && !data.items.length}
            selectedKey={openId ?? undefined}
            onRowClick={(r) => open(r._id)}
            empty={
              <EmptyState
                icon="wallet"
                title={hasFilters ? 'No records match' : 'No financial records yet'}
                description={hasFilters ? 'Try another search or clear a filter.' : 'Extra-hours payments and deferred charges appear here.'}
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
          {<Pagination page={page} total={data.total} pageSize={pageSize} onChange={setPage} />}
        </div>
        <FinancialRecordPanel key={`${openId}-${reloadKey}`} record={selected ?? (linked?._id === openId ? linked : null)} onChanged={() => setReloadKey((k) => k + 1)} />
      </div>
    </>
  );
}
