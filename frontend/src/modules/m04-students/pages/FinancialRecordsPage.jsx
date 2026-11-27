import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import api, { errorMessage } from '../../../api/client';
import { Alert, Button, Calendar, DataTable, EmptyState, FilterBar, Modal, NameCell, PageHeader, Pagination, SearchBar, SegmentedControl, StatusBadge, useFitRows } from '../../../components/ui';
import { useUrlFilters } from '../../../hooks';
import { FINANCIAL_STATUS_LABELS } from '../../m03-profile/labels';
import { downloadFinancialRecords } from '../../m01-auth/api';
import ExportButton from '../../m01-auth/components/ExportButton';
import { FinancialRecordDetails, ReverseAction, headline, optionLabel } from '../components/FinancialRecordPanel';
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

const dateOf = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

// One table, start to end: a click on a row opens the record's pop-up (details, history, Refund / Cancel charge).
const COLUMNS = [
  {
    key: 'student',
    header: 'Student',
    render: (r) => <NameCell name={r.student?.fullName ?? 'Unknown student'} sub={r.student?.student?.studentId} />,
  },
  {
    key: 'reference',
    header: 'Request',
    render: (r) => (
      <div className="m04-fin-ref">
        <span className="ot-mono">{[r.request?.reference, r.reference].filter(Boolean).join(' · ')}</span>
      </div>
    ),
  },
  { key: 'option', header: 'Settlement', render: (r) => <span className="m04-fin-nowrap">{optionLabel(r)}</span> },
  { key: 'amount', header: 'Amount', align: 'right', render: (r) => <b className="m04-fin-nowrap">{money(r.amount)}</b> },
  { key: 'status', header: 'Status', render: (r) => <span className="m04-fin-nowrap"><StatusBadge status={FINANCIAL_STATUS_LABELS[r.status] ?? r.status} /></span> },
  { key: 'date', header: 'Date', render: (r) => <span className="m04-fin-nowrap">{dateOf(r.createdAt)}</span> },
];

/**
 * MODULE 4 (reqs 98-102) + Module 1's export (req 127) on one page: every extra-hours payment and deferred charge.
 *  - 98-100: list, search (student ID, request ID, PAY- / DEF- reference) and filters (settlement option, status, date)
 *  - 101: the record's details in a pop-up when its row is clicked; 102: refund or cancel it there
 *  - 127: "Export N records (CSV)" downloads exactly the records the search and filters match (every page)
 * Failed and cancelled attempts are hidden by default (the "Current | All attempts" control beside the search, ?attempts=all);
 * choosing a Status filter shows exactly those statuses. The export always holds what the table shows.
 * Search, filters and page live in the URL, so a notification can link to
 * /financial-records?search=64-12345 (req 120).
 */
export default function FinancialRecordsPage() {
  const [params, setParams] = useSearchParams();
  const { search, setSearch, filters, setFilters, page, setPage, queryString: urlQuery } = useUrlFilters(FILTER_KEYS);
  const [data, setData] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  // rows per page = the whole rows that fit in the space left on the screen (the server is asked for that many)
  const fit = useFitRows({ rowHeight: 60, watch: loading, page, onPage: setPage });
  const queryString = useMemo(() => {
    const q = new URLSearchParams(urlQuery);
    q.set('limit', String(fit.size));
    return q.toString();
  }, [urlQuery, fit.size]);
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
    if (!fit.ready) return undefined; // the page size is not known before the first measure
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
  }, [listQuery, reloadKey, fit.ready]);

  // the pop-up of the clicked record
  const [selected, setSelected] = useState(null);
  const refresh = () => {
    setSelected(null);
    setReloadKey((k) => k + 1);
  };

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
          {/* which records the whole list shows: the live ones (default) or every attempt, failed and cancelled too.
              Picking one drops a Status filter, since the Status filter would decide what shows instead. */}
          <SegmentedControl
            shape="pill"
            label="Which records"
            options={[
              { value: 'current', label: 'Current' },
              { value: 'all', label: 'All attempts' },
            ]}
            value={filters.status ? 'none' : showAttempts ? 'all' : 'current'}
            onChange={(v) => {
              if (filters.status) setFilters({ ...filters, status: [] });
              setShowAttempts(v === 'all');
            }}
          />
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
        </div>
      </div>

      {error && <Alert tone="danger">{error}</Alert>}

      <div className="m04-fin ot-fit" ref={fit.ref}>
        <DataTable
          caption="Financial records"
          columns={COLUMNS}
          rows={data.items}
          loading={loading && !data.items.length}
          onRowClick={setSelected}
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
      </div>
      <div className="ot-fit-foot">
        <Pagination inline page={page} total={data.total} pageSize={fit.size} onChange={setPage} label="Financial records pages" />
      </div>

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? headline(selected) : ''}
        description={selected ? `${selected.student?.fullName ?? 'Unknown student'} · ${selected.student?.student?.studentId ?? ''}` : undefined}
        icon="wallet"
        width={520}
        footer={
          selected && (
            <>
              <Button variant="ghost" onClick={() => setSelected(null)}>
                Close
              </Button>
              <ReverseAction record={selected} onChanged={refresh} />
            </>
          )
        }
      >
        {selected && <FinancialRecordDetails record={selected} />}
      </Modal>
    </>
  );
}
