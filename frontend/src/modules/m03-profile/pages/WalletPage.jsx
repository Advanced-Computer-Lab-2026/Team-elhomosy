import { useEffect, useMemo, useState } from 'react';
import api, { errorMessage } from '../../../api/client';
import {
  PageHeader, Card, CardHeader, DataTable, Pagination, Badge, Button, SegmentedControl, EmptyState, Alert,
} from '../../../components/ui';
import WalletBalanceCard from '../components/WalletBalanceCard';
import WaitingPaymentCard from '../components/WaitingPaymentCard';
import PaymentDocumentModal from '../components/PaymentDocumentModal';

const PAGE_SIZE = 20;
const AWAITING_CHOICE = 'Awaiting Payment Choice'; // same status text the Extra Hours page uses
// Load up to the API maximum at once, so the totals, filter counts and filter are exact for every realistic wallet.
const FETCH_LIMIT = 100;

const money = (n) => `EGP ${Number(n ?? 0).toLocaleString('en-US')}`;
const date = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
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
 * Also a shortcut to extra-hours requests Awaiting Payment Choice; paying itself happens on the Extra Hours page.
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
    { value: 'credit', label: <>Refund credits {count(credits.length)}</> },
    { value: 'debit', label: <>Payment debits {count(debits.length)}</> },
  ];

  const header = <PageHeader title="My wallet" />;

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
      <div className="ot-col">
        <div className="ot-grid ot-grid--2">
          <WalletBalanceCard
            loading={walletLoading}
            balance={wallet.balance}
            latest={wallet.items[0]}
            credits={sum(credits)}
            debits={sum(debits)}
            partial={partial}
          />
<<<<<<< HEAD
          <WaitingPaymentCard
            loading={waitingLoading || walletLoading}
            error={waitingError}
            requests={waiting}
            balance={wallet.balance}
          />
        </div>

        <Card>
          <CardHeader
            title="Transaction history"
            icon="file"
            action={
              wallet.items.length > 0 && (
                <SegmentedControl label="Show transactions" options={views} value={view} onChange={changeView} />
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
          {!walletLoading && rows.length > 0 && (
            <div className="ot-row" style={{ justifyContent: 'space-between', font: '400 12.5px var(--font-sans)', color: 'var(--muted)' }}>
              <span>
                Showing {pageRows.length} of {rows.length} {rows.length === 1 ? 'transaction' : 'transactions'}
              </span>
              <span>Newest first</span>
            </div>
          )}
          {rows.length > PAGE_SIZE && <Pagination page={page} total={rows.length} pageSize={PAGE_SIZE} onChange={setPage} />}
=======
          {<Pagination page={page} total={data.total} pageSize={PAGE_SIZE} onChange={setPage} />}
>>>>>>> origin/feature/journey-hubs
        </Card>
      </div>

      <PaymentDocumentModal recordId={receiptFor} open={Boolean(receiptFor)} onClose={() => setReceiptFor(null)} />
    </>
  );
}
