import { useEffect, useState } from 'react';
import api, { errorMessage } from '../../../api/client';
import { PageHeader, Card, CardHeader, Stat, DataTable, Pagination, Badge, EmptyState, Alert } from '../../../components/ui';

const PAGE_SIZE = 20;

const money = (n) => `EGP ${Number(n ?? 0).toLocaleString('en-US')}`;
const date = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

const COLUMNS = [
  { key: 'createdAt', header: 'Date', render: (t) => date(t.createdAt) },
  {
    key: 'type',
    header: 'Type',
    render: (t) => (t.type === 'credit' ? <Badge tone="success">Refund credit</Badge> : <Badge tone="warning">Payment debit</Badge>),
  },
  { key: 'reference', header: 'Related request or payment', render: (t) => t.reference?.label ?? t.description ?? '—' },
  {
    key: 'amount',
    header: 'Amount',
    align: 'right',
    render: (t) => `${t.type === 'credit' ? '+' : '−'} ${money(t.amount)}`,
  },
  { key: 'balanceAfter', header: 'Resulting balance', align: 'right', render: (t) => money(t.balanceAfter) },
];

/** Req 89: the advising student's wallet balance and transaction history. */
export default function WalletPage() {
  const [data, setData] = useState({ balance: 0, items: [], total: 0 });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    api
      .get(`/profile/wallet?page=${page}&limit=${PAGE_SIZE}`)
      .then(({ data }) => {
        setData(data);
        setError('');
      })
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  }, [page]);

  return (
    <>
      <PageHeader title="My wallet" />
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="ot-col">
        <div className="ot-row">
          <Stat label="Wallet balance" value={loading ? '…' : money(data.balance)} icon="wallet" />
        </div>
        <Card>
          <CardHeader title="Transaction history" icon="file" req="89" />
          <DataTable
            columns={COLUMNS}
            rows={data.items}
            loading={loading}
            roomy
            empty={<EmptyState icon="wallet" title="No transactions yet" description="Refunds and payments will appear here." />}
          />
          {data.total > PAGE_SIZE && <Pagination page={page} total={data.total} pageSize={PAGE_SIZE} onChange={setPage} />}
        </Card>
      </div>
    </>
  );
}
