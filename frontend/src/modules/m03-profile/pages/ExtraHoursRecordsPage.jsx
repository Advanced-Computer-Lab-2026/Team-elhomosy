import { useEffect, useState } from 'react';
import api, { errorMessage } from '../../../api/client';
import { PageHeader, Card, CardHeader, DataTable, Pagination, Badge, EmptyState, Alert, SearchBar, FilterBar } from '../../../components/ui';
import { useAuth } from '../../../context/AuthContext';
import ExtraHoursHistoryDrawer from '../components/ExtraHoursHistoryDrawer';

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
      .then(({ data }) => {
        setData(data);
        setError('');
      })
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  }, [page, search, status]);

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
            columns={COLUMNS}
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
