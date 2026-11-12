import { useEffect, useState } from 'react';
import api, { errorMessage } from '../../../api/client';
import { PageHeader, Card, CardHeader, DataTable, Pagination, Badge, StatusBadge, EmptyState, Alert, SearchBar, FilterBar } from '../../../components/ui';
import { useAuth } from '../../../context/AuthContext';
import ExtraHoursHistoryDrawer from '../components/ExtraHoursHistoryDrawer';
import ReversalActions from '../components/ReversalActions';
import { FINANCIAL_STATUS_LABELS } from '../labels';

/** Req 102: the request's settlement record (latest first, ignoring failed and pending attempts). */
const settlementOf = (records, requestId) =>
  records.find((f) => String(f.request) === String(requestId) && !['failed', 'pending'].includes(f.status)) ?? null;

const PAGE_SIZE = 20;

const money = (n) => `EGP ${Number(n ?? 0).toLocaleString('en-US')}`;
const date = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

const COLUMNS = [
  { key: 'student', header: 'Student', render: (r) => (r.student ? `${r.student.fullName} (${r.student.student?.studentId ?? '—'})` : '—') },
  { key: 'requestDetails', header: 'Request', render: (r) => r.requestDetails },
  { key: 'amount', header: 'Amount', align: 'right', render: (r) => money(r.amount) },
  { key: 'settlementOption', header: 'Settlement', render: (r) => (r.settlementOption === 'wallet' ? <Badge tone="info">Wallet</Badge> : <Badge tone="neutral">Cash</Badge>) },
  { key: 'reference', header: 'Reference', render: (r) => r.reference ?? '—' },
  { key: 'createdAt', header: 'Date', render: (r) => date(r.createdAt) },
  {
    key: 'status',
    header: 'Status',
    render: (r) => {
      const tones = {
        pending: 'warning',
        approved: 'info',
        rejected: 'danger',
        paid: 'success',
      };
      return <Badge tone={tones[r.status] ?? 'neutral'}>{r.status.toUpperCase()}</Badge>;
    }
  },
];

export default function ExtraHoursRecordsPage() {
  const { user } = useAuth();
  const [historyFor, setHistoryFor] = useState(null); // req 95: the Coordinator opens a request's history
  const [records, setRecords] = useState([]); // req 102: the financial records of the rows on this page
  const [reloadKey, setReloadKey] = useState(0);
  const [data, setData] = useState({ items: [], total: 0 });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    const query = new URLSearchParams({
      page,
      limit: PAGE_SIZE,
      search,
      status,
    });

    api
      .get(`/profile/extra-hours?${query.toString()}`)
      .then(async ({ data }) => {
        setData(data);
        setError('');
        const ids = data.items.map((r) => r._id).join(',');
        const res = ids ? await api.get(`/profile/financial-records?request=${ids}`) : { data: { items: [] } };
        setRecords(res.data.items);
      })
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  }, [page, search, status, reloadKey]);

  // Req 102: the settlement record with its Refund / Cancel button
  const columns = [
    ...COLUMNS,
    {
      key: 'settlementRecord',
      header: 'Payment / deferred charge',
      render: (r) => {
        const record = settlementOf(records, r._id);
        if (!record) return '—';
        return (
          <div className="ot-row">
            <span className="ot-mono">{record.reference}</span>
            <StatusBadge status={FINANCIAL_STATUS_LABELS[record.status]} />
            <ReversalActions record={record} onReversed={() => setReloadKey((k) => k + 1)} />
          </div>
        );
      },
    },
  ];

  return (
    <>
      <PageHeader title="Extra-Hours Records" />
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="ot-col">
        <SearchBar
          value={search}
          onChange={setSearch}
          placeholder="Search by student name or ID..."
        />
        <FilterBar
          label="Status"
          options={[
            { label: 'Pending', value: 'pending' },
            { label: 'Approved', value: 'approved' },
            { label: 'Rejected', value: 'rejected' },
            { label: 'Paid', value: 'paid' },
          ]}
          value={status}
          onChange={setStatus}
        />
        <Card>
          <CardHeader title="Financial Records" icon="file" />
          <DataTable
            columns={columns}
            rows={data.items}
            loading={loading}
            roomy
            onRowClick={user?.role === 'coordinator' ? (r) => setHistoryFor(r._id) : undefined}
            empty={<EmptyState icon="wallet" title="No records found" description="Extra-hours financial records will appear here." />}
          />
          {data.total > PAGE_SIZE && <Pagination page={page} total={data.total} pageSize={PAGE_SIZE} onChange={setPage} />}
        </Card>
      </div>
      <ExtraHoursHistoryDrawer requestId={historyFor} open={Boolean(historyFor)} onClose={() => setHistoryFor(null)} />
    </>
  );
}
