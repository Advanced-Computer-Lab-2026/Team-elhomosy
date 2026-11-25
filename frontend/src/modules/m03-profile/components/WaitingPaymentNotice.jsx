import { Link } from 'react-router-dom';
import { Icon } from '../../../components/ui';

const EXTRA_HOURS_PATH = '/my-extra-hours'; // where the student actually pays (reqs 90-93)
const money = (n) => `EGP ${Number(n ?? 0).toLocaleString('en-US')}`;

/**
 * One line at the bottom of the wallet card: extra-hours requests still Awaiting Payment Choice, and whether the
 * balance covers them. Shown only when something is waiting; no payment logic here (that is on the Extra hours page).
 * Card (PayPal) attempts are not mentioned: they never touch the wallet.
 */
export default function WaitingPaymentNotice({ requests, balance }) {
  if (!requests?.length) return null;

  const total = requests.reduce((sum, r) => sum + Number(r.amount ?? 0), 0);
  const covers = balance >= total; // no split payments (req 91): short means pay another way
  const what =
    requests.length === 1
      ? `Request ${requests[0].reference ?? ''} is waiting for payment`
      : `${requests.length} extra-hours requests are waiting for payment`;
  const detail = covers
    ? requests.length === 1
      ? 'Your balance covers it.'
      : 'Your balance covers them.'
    : `Your balance is ${money(total - balance)} short, so pay by card or add it to your next installment.`;

  return (
    <div
      role="status"
      className="ot-row"
      style={{
        flexWrap: 'nowrap',
        gap: 'var(--space-3)',
        padding: '11px 14px',
        borderRadius: 'var(--radius-list)',
        background: covers ? 'var(--surface-alt)' : 'var(--warning-bg)',
        color: covers ? 'var(--text)' : 'var(--warning)',
        font: '400 13px/1.45 var(--font-sans)',
      }}
    >
      <Icon name="clock" size={16} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <strong>{what}</strong> · {money(total)}. {detail}
      </span>
      <Link
        to={EXTRA_HOURS_PATH}
        style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--primary)', fontWeight: 700, whiteSpace: 'nowrap' }}
      >
        Go to Extra hours
        <Icon name="arrowRight" size={14} />
      </Link>
    </div>
  );
}
