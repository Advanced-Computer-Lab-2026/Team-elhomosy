import { useEffect, useState } from 'react';
import api, { errorMessage } from '../../../api/client';
import { Card, CardHeader, DataTable, StatusBadge, Pagination, EmptyState, Alert, Button } from '../../../components/ui';
import { SETTLEMENT_OPTION_LABELS, PAYMENT_METHOD_LABELS, FINANCIAL_STATUS_LABELS } from '../labels';
import PaymentDocumentModal from './PaymentDocumentModal';

const PAGE_SIZE = 20;

const money = (n) => `EGP ${Number(n ?? 0).toLocaleString('en-US')}`;
const date = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/** Pay now shows its method; next installment shows which installment. */
const settlementText = (r) =>
  r.settlementOption === 'pay_now'
    ? `${SETTLEMENT_OPTION_LABELS.pay_now} · ${PAYMENT_METHOD_LABELS[r.method] ?? '—'}`
    : `${SETTLEMENT_OPTION_LABELS.next_installment} · ${r.installment?.label ?? '—'}`;

/** Req 94: paid payments have a receipt; outstanding deferred charges have a confirmation. Others have none. */
const documentLabel = (r) => {
  if (r.settlementOption === 'pay_now' && ['paid', 'refunded'].includes(r.status)) return 'Receipt';
  if (r.settlementOption === 'next_installment' && r.status === 'outstanding') return 'Confirmation';
  return null;
};

const columns = (openDocument) => [
  { key: 'date', header: 'Date', render: (r) => date(r.paidAt ?? r.confirmedAt ?? r.createdAt) },
  { key: 'request', header: 'Request', render: (r) => r.request?.reference ?? '—' },
  { key: 'reference', header: 'Reference', render: (r) => <span className="ot-mono">{r.reference}</span> },
  { key: 'settlementOption', header: 'Settlement option', render: settlementText },
  { key: 'amount', header: 'Amount', align: 'right', render: (r) => money(r.amount) },
  { key: 'status', header: 'Status', render: (r) => <StatusBadge status={FINANCIAL_STATUS_LABELS[r.status]} /> },
  {
    key: 'document',
    header: '',
    align: 'right',
    render: (r) =>
      documentLabel(r) && (
        <Button size="sm" variant="ghost" icon="file" onClick={() => openDocument(r._id)}>
          {documentLabel(r)}
        </Button>
      ),
  },
];

/** Req 97: the advising student's extra-hours payment and deferred-charge history. Req 94: its receipts and confirmations. */
export default function PaymentHistoryCard() {
  const [data, setData] = useState({ items: [], total: 0 });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [documentFor, setDocumentFor] = useState(null); // req 94: the record whose document is open

  useEffect(() => {
    setLoading(true);
    api
      .get(`/profile/my-payments?page=${page}&limit=${PAGE_SIZE}`)
      .then(({ data }) => {
        setData(data);
        setError('');
      })
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  }, [page]);

  return (
    <Card>
      <CardHeader title="Payment and deferred-charge history" icon="wallet" />
      {error && <Alert tone="danger">{error}</Alert>}
      <DataTable
        columns={columns(setDocumentFor)}
        rows={data.items}
        loading={loading}
        empty={<EmptyState icon="wallet" title="No payments or deferred charges yet" description="They appear here once you settle an approved request." />}
      />
      {data.total > PAGE_SIZE && <Pagination page={page} total={data.total} pageSize={PAGE_SIZE} onChange={setPage} />}
      <PaymentDocumentModal recordId={documentFor} open={Boolean(documentFor)} onClose={() => setDocumentFor(null)} />
    </Card>
  );
}
