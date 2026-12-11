import { useEffect, useMemo, useState } from 'react';
import api, { errorMessage } from '../../../api/client';
import {
  PageHeader, Card, CardHeader, DataTable, Pagination, Badge, Button, Tabs, EmptyState, Alert,
} from '../../../components/ui';
import WalletBalanceCard from '../components/WalletBalanceCard';
import WaitingPaymentNotice from '../components/WaitingPaymentNotice';
import PaymentDocumentModal from '../components/PaymentDocumentModal';
import { formatMoney as money } from '../../../utils/format';
import { assistTarget } from '../../../assistant/driver/assistId';

const PAGE_SIZE = 20;
const AWAITING_CHOICE = 'Awaiting Payment Choice'; // same status text the Extra hours page uses
// Load up to the API maximum at once, so the totals, filter counts and filter are exact for every realistic wallet.
const FETCH_LIMIT = 100;


const date = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' , timeZone: 'Africa/Cairo' });
const isCredit = (t) => t.type === 'credit';
const sum = (items) => items.reduce((s, t) => s + Number(t.amount ?? 0), 0);

/** Req 94: a transaction tied to a payment record opens that payment's receipt (a refund opens the refunded payment). */
const hasReceipt = (t) => t.reference?.kind === 'FinancialRecord' && Boolean(t.reference?.id);

const count = (n) => <span className="ot-tab__count">{n}</span>;

// Column names follow req 89 word for word: amount, date, related request or payment, resulting balance.
const columns = (openReceipt) => [
  { key: 'createdAt', header: 'Date', width: '14%', render: (t) => date(t.createdAt) },
  {
    key: 'reference',
    header: 'Related request or payment',
    // What happened (description), then which request or payment it belongs to (reference label).
    render: (t) => (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2, whiteSpace: 'normal' }}>
        <span style={{ fontWeight: 600 }}>{t.description || t.reference?.label || '—'}</span>
        {t.description && t.reference?.label && (
          <span style={{ font: '400 12px var(--font-sans)', color: 'var(--muted)' }}>{t.reference.label}</span>
        )}
      </div>
    ),
  },
  {
    key: 'type',
    header: 'Type',
    width: '16%',
    render: (t) => (isCredit(t) ? <Badge tone="success">Refund credit</Badge> : <Badge tone="warning">Payment debit</Badge>),
  },
  {
    key: 'amount',
    header: 'Amount',
    align: 'right',
    width: '14%',
    render: (t) => (
      <span style={{ fontWeight: 700, color: isCredit(t) ? 'var(--success)' : 'var(--warning)' }}>
        {isCredit(t) ? '+' : '−'} {money(t.amount)}
      </span>
    ),
  },
  { key: 'balanceAfter', header: 'Resulting balance', align: 'right', width: '16%', render: (t) => money(t.balanceAfter) },
  {
    key: 'receipt',
    header: '',
    align: 'right',
    width: '11%',
    render: (t) =>
      hasReceipt(t) && (
        <Button size="sm" variant="ghost" icon="file" onClick={() => openReceipt(t.reference.id)}>
          Receipt
        </Button>
      ),
  },
];

/**
 * Req 89: the advising student's wallet balance and transaction history (refund credits and payment debits).
 * Also a shortcut to extra hours requests Awaiting Payment Choice; paying itself happens on the Extra Hours page.
 */
export default function WalletPage() {
  const [wallet, setWallet] = useState({ balance: 0, items: [], total: 0 });
  const [walletLoading, setWalletLoading] = useState(true);
  const [walletError, setWalletError] = useState('');

  const [waiting, setWaiting] = useState([]);
  const [waitingLoading, setWaitingLoading] = useState(true);
  const [waitingError, setWaitingError] = useState('');

  const [reloadKey, setReloadKey] = useState(0);
  const [view, setView] = useState('all'); // all | credit | debit
  const [page, setPage] = useState(1);
  const [receiptFor, setReceiptFor] = useState(null);

  useEffect(() => {
    setWalletLoading(true);
    api
      .get(`/profile/wallet?limit=${FETCH_LIMIT}`)
      .then(({ data }) => {
        setWallet(data);
        setWalletError('');
      })
      .catch((err) => setWalletError(errorMessage(err)))
      .finally(() => setWalletLoading(false));
  }, [reloadKey]);

  useEffect(() => {
    setWaitingLoading(true);
    api
      .get(`/profile/my-extra-hours?limit=${FETCH_LIMIT}`)
      .then(({ data }) => {
        setWaiting(data.items.filter((r) => r.settlementStatus === AWAITING_CHOICE));
        setWaitingError('');
      })
      .catch((err) => setWaitingError(errorMessage(err)))
      .finally(() => setWaitingLoading(false));
  }, [reloadKey]);

  const credits = useMemo(() => wallet.items.filter(isCredit), [wallet.items]);
  const debits = useMemo(() => wallet.items.filter((t) => !isCredit(t)), [wallet.items]);
  const rows = view === 'credit' ? credits : view === 'debit' ? debits : wallet.items;
  const pageRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const partial = wallet.total > wallet.items.length ? `Totals cover your latest ${wallet.items.length} transactions.` : undefined;

  const changeView = (v) => {
    setView(v);
    setPage(1);
  };

  const views = [
    { value: 'all', label: <>All {count(wallet.items.length)}</> },
    { value: 'credit', label: <>Refund Credits {count(credits.length)}</> },
    { value: 'debit', label: <>Payment Debits {count(debits.length)}</> },
  ];

  const header = <PageHeader title="Wallet" />;

  // Without the wallet there is nothing reliable to show, so the page shows only the error and a retry.
  if (walletError) {
    return (
      <>
        {header}
        <Alert tone="danger" title="Couldn't load your wallet">
          {walletError} Your balance hasn't changed.{' '}
          <Button size="sm" variant="ghost" onClick={() => setReloadKey((k) => k + 1)}>
            Try again
          </Button>
        </Alert>
      </>
    );
  }

  return (
    <>
      {header}
      {/* One card: the balance summary on top, a line, then the transaction history. It fills the content area down to
          the bottom of the page (flex: 1 0 auto in the shell's column), like the other pages. */}
      <Card style={{ flex: '1 0 auto', padding: 'var(--space-5) var(--space-6)', gap: 'var(--space-5)' }}>
        <WalletBalanceCard
          loading={walletLoading}
          balance={wallet.balance}
          latest={wallet.items[0]}
          credits={sum(credits)}
          debits={sum(debits)}
          partial={partial}
        >
          {/* Optional extra: if the waiting requests can't be loaded, the wallet still shows without the line. */}
          {!waitingLoading && !waitingError && <WaitingPaymentNotice requests={waiting} balance={wallet.balance} />}
        </WalletBalanceCard>

        <div style={{ borderTop: '1px solid var(--border)' }} aria-hidden="true" />

        <div className="ot-col" style={{ gap: 'var(--space-3)' }} {...assistTarget('wallet.history')}>
          <CardHeader
            title="Transaction history"
            icon="file"
            action={
              wallet.items.length > 0 && (
                <Tabs label="Show transactions" tabs={views.map((v) => ({ id: v.value, label: v.label }))} value={view} onChange={changeView} />
              )
            }
          />
          <DataTable
            columns={columns(setReceiptFor)}
            rows={pageRows}
            loading={walletLoading}
            roomy
            caption="Wallet transactions, newest first"
            empty={
              <EmptyState
                icon="wallet"
                title={view === 'all' ? 'No transactions yet' : view === 'credit' ? 'No refund credits yet' : 'No payment debits yet'}
                description="Refund credits and payment debits will appear here."
              />
            }
          />
          {/* Shared rule: Pagination sits under every table and is the only place the count is shown. */}
          {!walletLoading && <Pagination page={page} total={rows.length} pageSize={PAGE_SIZE} onChange={setPage} />}
        </div>
      </Card>

      <PaymentDocumentModal recordId={receiptFor} open={Boolean(receiptFor)} onClose={() => setReceiptFor(null)} />
    </>
  );
}
