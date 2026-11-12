import { useEffect, useState } from 'react';
import api, { errorMessage } from '../../../api/client';
import { PageHeader, Card, CardHeader, DataTable, Pagination, Badge, StatusBadge, EmptyState, Alert, SearchBar, FilterBar, TextField } from '../../../components/ui';
import { useAuth } from '../../../context/AuthContext';
import ExtraHoursHistoryDrawer from '../../m03-profile/components/ExtraHoursHistoryDrawer';
import ReversalActions from '../../m03-profile/components/ReversalActions';
import { FINANCIAL_STATUS_LABELS, PAYMENT_METHOD_LABELS } from '../../m03-profile/labels';

const PAGE_SIZE = 20;

const money = (n) => `EGP ${Number(n ?? 0).toLocaleString('en-US')}`;
const date = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const recordDate = (r) => r.paidAt ?? r.confirmedAt ?? r.reversal?.at ?? r.createdAt;
const settlementLabel = (option) => ({
  pay_now: 'Immediate payment',
  next_installment: 'Deferred to next installment',
}[option] ?? option);

const FILTERS = [
  {
    id: 'settlementOption',
    label: 'Settlement',
    multiple: true,
    options: [
      { value: 'pay_now', label: 'Immediate payment' },
      { value: 'next_installment', label: 'Deferred to next installment' },
    ],
  },
  {
    id: 'status',
    label: 'Status',
    multiple: true,
    options: [
      { value: 'pending', label: 'Pending' },
      { value: 'paid', label: 'Paid' },
      { value: 'failed', label: 'Failed' },
      { value: 'cancelled', label: 'Cancelled' },
      { value: 'outstanding', label: 'Outstanding' },
      { value: 'refunded', label: 'Refunded' },
    ],
  },
];

const COLUMNS = [
  { key: 'student', header: 'Student', render: (r) => (r.student ? `${r.student.fullName} (${r.student.student?.studentId ?? '—'})` : '—') },
  {
    key: 'request',
    header: 'Request',
    render: (r) => (
      <div className="ot-col">
        <span>{r.request?.reference ?? '—'}</span>
        {r.request?.requestDetails && <span className="ot-muted">{r.request.requestDetails}</span>}
      </div>
    ),
  },
  { key: 'amount', header: 'Amount', align: 'right', render: (r) => money(r.amount) },
  {
    key: 'settlementOption',
    header: 'Settlement',
    render: (r) => (
      <div className="ot-col">
        <Badge tone={r.method === 'wallet' ? 'info' : 'neutral'}>{settlementLabel(r.settlementOption)}</Badge>
        {r.method && <span className="ot-muted">{PAYMENT_METHOD_LABELS[r.method] ?? r.method}</span>}
      </div>
    ),
  },
  { key: 'reference', header: 'Reference', render: (r) => r.reference ?? '—' },
  { key: 'date', header: 'Date', render: (r) => date(recordDate(r)) },
  { key: 'status', header: 'Status', render: (r) => <StatusBadge status={FINANCIAL_STATUS_LABELS[r.status] ?? r.status} /> },
];

export default function FinancialRecordsPage() {
  const { user } = useAuth();
  const [historyFor, setHistoryFor] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [data, setData] = useState({ items: [], total: 0 });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState({});
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    const query = new URLSearchParams({ page, limit: PAGE_SIZE, search });
    for (const [key, values] of Object.entries(filters)) {
      if (values.length) query.set(key, values.join(','));
    }
    if (dateFrom) query.set('dateFrom', dateFrom);
    if (dateTo) query.set('dateTo', dateTo);

    api
      .get(`/students/financial-records?${query.toString()}`)
      .then(({ data }) => {
        setData(data);
        setError('');
      })
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  }, [page, search, filters, dateFrom, dateTo, reloadKey]);

  const updateFilters = (next) => {
    setFilters(next);
    setPage(1);
  };

  const columns = [
    ...COLUMNS,
    {
      key: 'actions',
      header: 'Actions',
      render: (record) => <ReversalActions record={record} onReversed={() => setReloadKey((key) => key + 1)} />,
    },
  ];

  return (
    <>
      <PageHeader title="Financial Records" />
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="ot-col">
        <SearchBar
          value={search}
          onSearch={(value) => {
            setSearch(value);
            setPage(1);
          }}
          placeholder="Search by student ID, request ID, transaction or deferred-charge reference..."
        />
        <FilterBar filters={FILTERS} values={filters} onChange={updateFilters} />
        <div className="ot-row">
          <TextField
            type="date"
            label="From date"
            value={dateFrom}
            onChange={(event) => {
              setDateFrom(event.target.value);
              setPage(1);
            }}
          />
          <TextField
            type="date"
            label="To date"
            value={dateTo}
            onChange={(event) => {
              setDateTo(event.target.value);
              setPage(1);
            }}
          />
        </div>
        <Card>
          <CardHeader title="Financial Records" icon="file" />
          <DataTable
            columns={columns}
            rows={data.items}
            loading={loading}
            roomy
            onRowClick={user?.role === 'coordinator' ? (r) => r.request?._id && setHistoryFor(r.request._id) : undefined}
            empty={<EmptyState icon="wallet" title="No records found" description="Extra-hours financial records will appear here." />}
          />
          {data.total > PAGE_SIZE && <Pagination page={page} total={data.total} pageSize={PAGE_SIZE} onChange={setPage} />}
        </Card>
      </div>
      <ExtraHoursHistoryDrawer requestId={historyFor} open={Boolean(historyFor)} onClose={() => setHistoryFor(null)} />
    </>
  );
}
