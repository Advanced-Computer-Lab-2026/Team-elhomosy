import { useState } from 'react';
import api, { errorMessage } from '../../../api/client';
import { Alert, Button, DecisionConfirm, Icon, useToast } from '../../../components/ui';
import { FINANCIAL_STATUS_LABELS, PAYMENT_METHOD_LABELS } from '../../m03-profile/labels';

const money = (n) => `EGP ${Number(n ?? 0).toLocaleString('en-US')}`;
const when = (d) => (d ? new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

/** "Wallet", "PayPal" or "Installment": how the record is settled. */
export const optionLabel = (r) => (r.settlementOption === 'next_installment' ? 'Installment' : PAYMENT_METHOD_LABELS[r.method] ?? 'Immediate');

/** The record in one line: "EGP 800 paid from wallet", "EGP 2,000 deferred to Spring installment"… */
function headline(r) {
  const amount = money(r.amount);
  const via = r.method === 'wallet' ? 'from wallet' : r.method === 'gateway' ? 'by PayPal' : '';
  switch (r.status) {
    case 'paid':
      return `${amount} paid ${via}`.trim();
    case 'refunded':
      return `${amount} refunded to wallet`;
    case 'outstanding':
      return `${amount} deferred${r.installment?.label ? ` to ${r.installment.label}` : ''}`;
    case 'cancelled':
      return `${amount} ${r.settlementOption === 'next_installment' ? 'deferred charge cancelled' : 'payment cancelled'}`;
    case 'failed':
      return `${amount} payment failed`;
    default:
      return `${amount} ${FINANCIAL_STATUS_LABELS[r.status]?.toLowerCase() ?? r.status}`;
  }
}

/** Req 102: what can be undone on this record, or null. The warning is shown in the confirmation. */
function reversalOf(r) {
  if (r.reversal) return null; // only once
  if (r.settlementOption === 'pay_now' && r.status === 'paid')
    return {
      url: 'refund',
      label: `Refund ${money(r.amount)} to wallet`,
      warning: `${money(r.amount)} goes back to the student's wallet and the extra hours are revoked. A payment can be refunded only once, so this cannot be undone.`,
      done: 'Refunded to the student wallet',
    };
  if (r.settlementOption === 'next_installment' && r.status === 'outstanding')
    return {
      url: 'cancel',
      label: 'Cancel deferred charge',
      warning: `${money(r.amount)} is removed from the next installment, the wallet is not credited, and the extra hours are revoked. This cannot be undone.`,
      done: 'Deferred charge cancelled',
    };
  return null;
}

/**
 * MODULE 4 (req 101) + req 102: the open financial record next to the list. The title already says the amount,
 * status and method, so the panel adds only the student, what was bought, the refund /
 * cancel action (its warning is in the confirmation) and the dated history.
 */
export default function FinancialRecordPanel({ record: r, onChanged }) {
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!r) {
    return (
      <aside className="m04-fin-panel m04-fin-panel--empty">
        <Icon name="file" size={26} />
        <span>Choose a record to see its details.</span>
      </aside>
    );
  }

  const action = reversalOf(r);
  // Oldest first, so it reads as a timeline. A note that only repeats the status ("Paid on PayPal") is left out.
  const history = [...(r.history ?? [])].sort((a, b) => new Date(a.at) - new Date(b.at));
  const usefulNote = (h) => {
    const label = (FINANCIAL_STATUS_LABELS[h.status] ?? h.status).toLowerCase();
    // the refund / cancellation reason gets its own callout on that step (below)
    if (h.note && h.note === r.reversal?.reason) return null;
    return h.note && !h.note.toLowerCase().startsWith(label) ? h.note : null;
  };

  const reverse = async () => {
    setBusy(true);
    setError('');
    try {
      await api.post(`/profile/financial-records/${r._id}/${action.url}`);
      toast(action.done);
      setConfirming(false);
      onChanged?.();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside className="m04-fin-panel" aria-label="Financial record">
      <div className="m04-fin-panel__head">
        <h2 className="m04-fin-panel__title">{headline(r)}</h2>
        {/* the request and the transaction or deferred-charge reference (req 101); the student is in the row on the left */}
        <div className="m04-fin-panel__sub ot-mono">{[r.request?.reference, r.reference].filter(Boolean).join(' · ')}</div>
        {r.request?.requestDetails && <div className="m04-fin-panel__what">{r.request.requestDetails}</div>}
      </div>


      {action && (
        <Button variant="primary" block icon={action.url === 'refund' ? 'wallet' : 'x'} onClick={() => setConfirming(true)}>
          {action.label}
        </Button>
      )}

      {history.length > 0 && (
        <div className="m04-fin-panel__history">
          <span className="m04-fin-panel__label">History</span>
          <ol className="m04-fin-timeline">
            {history.map((h, i) => (
              <li key={`${h.status}-${h.at}-${i}`} className={i === history.length - 1 ? 'is-last' : undefined}>
                <span className="m04-fin-timeline__dot" aria-hidden="true" />
                <span>
                  <b>{FINANCIAL_STATUS_LABELS[h.status] ?? h.status}</b>
                  <span className="m04-fin-timeline__when">{when(h.at)}</span>
                  {usefulNote(h) && <span className="m04-fin-timeline__note">{usefulNote(h)}</span>}
                  {/* the Coordinator's reason, on the refund / cancellation step it explains (req 102) */}
                  {r.reversal?.reason && h.status === r.status && i === history.length - 1 && (
                    <span className="m04-fin-timeline__reason">
                      <span className="m04-fin-timeline__reason-label">{r.reversal.kind === 'refund' ? 'Reason for the refund' : 'Reason for the cancellation'}</span>
                      {r.reversal.reason}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {action && (
        <DecisionConfirm
          open={confirming}
          onClose={() => setConfirming(false)}
          onConfirm={reverse}
          loading={busy}
          tone="danger"
          title={action.url === 'refund' ? `Refund ${money(r.amount)} to ${r.student?.fullName ?? 'the student'}?` : `Cancel deferred charge ${r.reference}?`}
          confirmLabel={action.url === 'refund' ? `Refund ${money(r.amount)}` : 'Cancel charge'}
        >
          <Alert tone="danger" title="This cannot be undone">
            {action.warning}
          </Alert>
          {error && <Alert tone="danger">{error}</Alert>}
        </DecisionConfirm>
      )}
    </aside>
  );
}
