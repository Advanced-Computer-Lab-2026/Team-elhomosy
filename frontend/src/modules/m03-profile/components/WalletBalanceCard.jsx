const money = (n) => `EGP ${Number(n ?? 0).toLocaleString('en-US')}`;
const date = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

// The dark card reuses the sidebar tokens, so it matches the app shell and never needs a hex colour.
const styles = {
  card: {
    background: 'var(--sidebar)',
    color: 'var(--sidebar-active-text)',
    borderRadius: 'var(--radius-card)',
    padding: 'var(--space-5) var(--space-6)',
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-2)',
    minWidth: 0,
  },
  label: { font: '700 11px var(--font-sans)', letterSpacing: '.08em', textTransform: 'uppercase', color: 'var(--sidebar-muted)' },
  value: { font: '800 36px/1.1 var(--font-sans)', letterSpacing: '-.01em', margin: '2px 0 4px' },
  chip: { background: 'var(--sidebar-active)', borderRadius: 'var(--radius-pill)', padding: '3px 10px', font: '700 12px var(--font-sans)', whiteSpace: 'nowrap' },
  sub: { font: '400 13px var(--font-sans)', color: 'var(--sidebar-text)' },
  split: {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    gap: 'var(--space-3)',
    borderTop: '1px solid var(--sidebar-border)',
    paddingTop: 'var(--space-3)',
  },
  splitLabel: { font: '400 12px var(--font-sans)', color: 'var(--sidebar-muted)' },
  splitValue: { font: '700 16px var(--font-sans)', marginTop: 2 },
  placeholder: { background: 'var(--sidebar-active)', borderRadius: 'var(--radius-sm)' },
};

/** The most recent transaction, in one line under the balance. */
function LatestChange({ latest }) {
  if (!latest) return <div style={styles.sub}>Refunds for cancelled extra hours are added here.</div>;
  const credit = latest.type === 'credit';
  return (
    <div className="ot-row" style={{ gap: 'var(--space-2)' }}>
      <span style={styles.chip}>
        {credit ? '+' : '−'} {money(latest.amount)}
      </span>
      <span style={styles.sub}>
        {credit ? 'Refund credit' : 'Payment debit'} on {date(latest.createdAt)}
      </span>
    </div>
  );
}

/**
 * Req 89: the advising student's wallet balance, its latest change and the refund credits / payment debits totals.
 * `partial`: the totals only cover the transactions that were loaded.
 */
export default function WalletBalanceCard({ balance, latest, credits, debits, partial, loading }) {
  if (loading) {
    return (
      <section style={styles.card} aria-busy="true" aria-label="Loading your wallet balance">
        <div style={{ ...styles.placeholder, width: 130, height: 12 }} />
        <div style={{ ...styles.placeholder, width: 220, height: 38, margin: '4px 0' }} />
        <div style={{ ...styles.placeholder, width: 190, height: 14 }} />
        <div style={styles.split}>
          <div style={{ ...styles.placeholder, height: 34 }} />
          <div style={{ ...styles.placeholder, height: 34 }} />
        </div>
      </section>
    );
  }

  return (
    <section style={styles.card} aria-label="Wallet balance">
      <div style={styles.label}>Available balance</div>
      <div style={styles.value}>{money(balance)}</div>
      <LatestChange latest={latest} />
      {/* pushes the totals to the bottom when the card is taller than its content */}
      <div style={{ flex: 1, minHeight: 'var(--space-2)' }} />
      <div style={styles.split}>
        <div>
          <div style={styles.splitLabel}>Refund credits</div>
          <div style={styles.splitValue}>{money(credits)}</div>
        </div>
        <div>
          <div style={styles.splitLabel}>Payment debits</div>
          <div style={styles.splitValue}>{money(debits)}</div>
        </div>
      </div>
      {partial && <div style={styles.splitLabel}>{partial}</div>}
    </section>
  );
}
