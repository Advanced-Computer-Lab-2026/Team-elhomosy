import { Icon } from '../../../components/ui';
import { formatMoney as money } from '../../../utils/format';
import { assistTarget } from '../../../assistant/driver/assistId';


const date = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' , timeZone: 'Africa/Cairo' });

const styles = {
  section: { display: 'flex', flexDirection: 'column', gap: 'var(--space-4)', minWidth: 0 },
  label: { font: '700 11px var(--font-sans)', letterSpacing: '.08em', textTransform: 'uppercase', color: 'var(--muted)' },
  value: { font: '800 34px/1.15 var(--font-sans)', letterSpacing: '-.01em', color: 'var(--nav-active-text)' },
  sub: { font: '400 13px var(--font-sans)', color: 'var(--muted)', marginTop: 4 },
  totals: { gap: 'var(--space-8)', paddingLeft: 'var(--space-6)', borderLeft: '1px solid var(--border)' },
  totalLabel: { font: '400 12.5px var(--font-sans)', color: 'var(--muted)' },
  totalValue: { font: '700 17px var(--font-sans)', marginTop: 2 },
  placeholder: { background: 'var(--surface-alt)', borderRadius: 'var(--radius-sm)' },
};

/** "Last change: + EGP 4,000 refund credit on 20 Oct 2026", or what the wallet is for when it is empty. */
function LatestChange({ latest }) {
  if (!latest) return <div style={styles.sub}>Refunds for cancelled extra hours are added here.</div>;
  const credit = latest.type === 'credit';
  return (
    <div style={styles.sub}>
      Last change:{' '}
      <span style={{ fontWeight: 600, color: credit ? 'var(--success)' : 'var(--warning)' }}>
        {credit ? '+' : '−'} {money(latest.amount)}
      </span>{' '}
      {credit ? 'refund credit' : 'payment debit'} on {date(latest.createdAt)}
    </div>
  );
}

/**
 * Req 89: the wallet summary, the top part of the Wallet page's one card (no card of its own). Balance and its latest
 * change on the left, refund credit and payment debit totals on the right. `children` (optional) is a one-line notice
 * shown at the bottom. `partial`: the totals only cover the transactions that were loaded.
 */
export default function WalletBalanceCard({ balance, latest, credits, debits, partial, loading, children }) {
  if (loading) {
    return (
      <section style={styles.section} aria-busy="true" aria-label="Loading your wallet balance">
        <div className="ot-row" style={{ gap: 'var(--space-4)' }}>
          <div style={{ ...styles.placeholder, width: 48, height: 48, borderRadius: 14 }} />
          <div className="ot-col" style={{ gap: 'var(--space-2)' }}>
            <div style={{ ...styles.placeholder, width: 120, height: 11 }} />
            <div style={{ ...styles.placeholder, width: 200, height: 34 }} />
            <div style={{ ...styles.placeholder, width: 260, height: 13 }} />
          </div>
        </div>
      </section>
    );
  }

  return (
    <section style={styles.section} aria-label="Wallet balance" {...assistTarget('wallet.balance')}>
      <div className="ot-row" style={{ justifyContent: 'space-between', gap: 'var(--space-6)' }}>
        <div className="ot-row" style={{ gap: 'var(--space-4)', flexWrap: 'nowrap', minWidth: 0 }}>
          <span className="ot-cardhead__icon" style={{ width: 48, height: 48, borderRadius: 14 }} aria-hidden="true">
            <Icon name="wallet" size={22} />
          </span>
          <div style={{ minWidth: 0 }}>
            <div style={styles.label}>Available balance</div>
            <div style={styles.value}>{money(balance)}</div>
            <LatestChange latest={latest} />
          </div>
        </div>
        <div className="ot-row" style={styles.totals}>
          <div>
            <div style={styles.totalLabel}>Refund credits</div>
            <div style={{ ...styles.totalValue, color: 'var(--success)' }}>+ {money(credits)}</div>
          </div>
          <div>
            <div style={styles.totalLabel}>Payment debits</div>
            <div style={{ ...styles.totalValue, color: 'var(--warning)' }}>− {money(debits)}</div>
          </div>
        </div>
      </div>
      {partial && <div style={styles.totalLabel}>{partial}</div>}
      {children}
    </section>
  );
}
