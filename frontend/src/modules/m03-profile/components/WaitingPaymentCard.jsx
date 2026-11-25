import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardHeader, StatusBadge, Button, Icon, Spinner, Alert } from '../../../components/ui';
import ExtraHoursHistoryDrawer from './ExtraHoursHistoryDrawer';

const AWAITING_CHOICE = 'Awaiting Payment Choice';
const EXTRA_HOURS_PATH = '/my-extra-hours'; // where the student actually pays (reqs 90-93)

const money = (n) => `EGP ${Number(n ?? 0).toLocaleString('en-US')}`;
const muted = { font: '400 12.5px var(--font-sans)', color: 'var(--muted)' };

/** How much of the request the balance covers. No split payments (req 91), so short = pay another way. */
function CoverageBar({ balance, amount }) {
  const covers = balance >= amount;
  const percent = amount > 0 ? Math.min(100, Math.round((balance / amount) * 100)) : 100;
  return (
    <div className="ot-col" style={{ gap: 'var(--space-2)' }}>
      <div
        role="meter"
        aria-label="Wallet balance compared to the amount due"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        style={{ height: 9, borderRadius: 'var(--radius-pill)', background: 'var(--surface-alt)', overflow: 'hidden' }}
      >
        <div style={{ width: `${percent}%`, height: '100%', borderRadius: 'var(--radius-pill)', background: covers ? 'var(--primary)' : 'var(--warning)' }} />
      </div>
      {covers ? (
        <div className="ot-row" style={{ justifyContent: 'space-between', ...muted }}>
          <span>
            <strong style={{ color: 'var(--text)' }}>{money(balance - amount)}</strong> left after paying from your wallet
          </span>
          <span style={{ display: 'inline-flex', gap: 4, alignItems: 'center', color: 'var(--success)', fontWeight: 600 }}>
            <Icon name="checkCircle" size={14} />
            Balance covers it
          </span>
        </div>
      ) : (
        <Alert tone="warning" icon="info">
          Your balance is {money(amount - balance)} short. Pay by card or add it to your next installment.
        </Alert>
      )}
    </div>
  );
}

/** One request waiting for payment: amount, coverage, and the way to the Extra Hours page. */
function SingleRequest({ request, balance }) {
  const [historyOpen, setHistoryOpen] = useState(false);
  return (
    <>
      <div className="ot-row" style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
        <span style={{ font: '700 16px var(--font-sans)' }}>Request {request.reference ?? ''}</span>
        <span style={{ font: '800 24px var(--font-sans)' }}>{money(request.amount)}</span>
      </div>
      <CoverageBar balance={balance} amount={request.amount} />
      <div className="ot-row" style={{ marginTop: 'auto' }}>
        <Button as={Link} to={EXTRA_HOURS_PATH} variant="primary" icon="wallet" style={{ flex: 1 }}>
          Choose how to pay
        </Button>
        <Button variant="ghost" icon="clock" onClick={() => setHistoryOpen(true)}>
          History
        </Button>
      </div>
      <ExtraHoursHistoryDrawer requestId={request._id} open={historyOpen} onClose={() => setHistoryOpen(false)} />
    </>
  );
}

/** Several requests waiting: one short row each, so no row needs its own big card. */
function RequestList({ requests, balance }) {
  return (
    <div className="ot-col" style={{ gap: 0 }}>
      {requests.map((r) => (
        <div
          key={r._id}
          className="ot-row"
          style={{ justifyContent: 'space-between', padding: 'var(--space-3) 0', borderTop: '1px solid var(--border)' }}
        >
          <div>
            <div style={{ fontWeight: 600 }}>Request {r.reference ?? ''}</div>
            <div style={muted}>{balance >= r.amount ? 'Your balance covers it' : `${money(r.amount - balance)} short`}</div>
          </div>
          <div className="ot-row">
            <strong>{money(r.amount)}</strong>
            <Button as={Link} to={EXTRA_HOURS_PATH} size="sm">
              Choose how to pay
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Wallet page shortcut (no payment logic here): the student's extra-hours requests still Awaiting Payment Choice,
 * and whether the wallet balance covers them. Paying happens on the Extra Hours page.
 * Card (PayPal) attempts are not shown here: they never touch the wallet.
 */
export default function WaitingPaymentCard({ requests, balance, loading, error }) {
  if (loading) {
    return (
      <Card>
        <Spinner label="Checking for payments…" />
      </Card>
    );
  }

  if (error) {
    return (
      <Card>
        <CardHeader title="Waiting for payment" icon="clock" />
        <Alert tone="danger">Couldn't check for requests waiting for payment. {error}</Alert>
      </Card>
    );
  }

  if (requests.length === 0) {
    return (
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 'var(--space-3)' }}>
        <span className="ot-cardhead__icon" style={{ width: 40, height: 40, borderRadius: 12 }} aria-hidden="true">
          <Icon name="checkCircle" size={18} />
        </span>
        <div>
          <div style={{ font: '700 15px var(--font-sans)' }}>Nothing to pay</div>
          <div style={muted}>No extra-hours requests are waiting for payment.</div>
        </div>
      </Card>
    );
  }

  const several = requests.length > 1;
  const total = requests.reduce((sum, r) => sum + Number(r.amount ?? 0), 0);
  const subtitle = several
    ? `${requests.length} requests · total ${money(total)}`
    : balance >= requests[0].amount
      ? 'You can pay this from your wallet'
      : "Your balance doesn't cover this yet";

  return (
    <Card>
      <CardHeader title="Waiting for payment" icon="clock" action={!several && <StatusBadge status={AWAITING_CHOICE} />} />
      <div style={{ ...muted, marginTop: 'calc(-1 * var(--space-2))' }}>{subtitle}</div>
      {several ? <RequestList requests={requests} balance={balance} /> : <SingleRequest request={requests[0]} balance={balance} />}
    </Card>
  );
}
