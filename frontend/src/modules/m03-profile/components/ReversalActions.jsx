import { useState } from 'react';
import api, { errorMessage } from '../../../api/client';
import { Button, ConfirmDialog, TextField, Alert, useToast } from '../../../components/ui';

const money = (n) => `EGP ${Number(n ?? 0).toLocaleString('en-US')}`;

/**
 * Req 102: the Coordinator / Administrator refunds a paid charge (to the student's wallet) or cancels an unpaid
 * deferred charge (wallet untouched). Both revoke the extra hours and keep the reversal history.
 * Put it on any page that shows a financial record, e.g. Module 4's record details page (req 101):
 *   <ReversalActions record={record} onReversed={(updated) => ...} />
 * record needs _id, reference, amount, settlementOption and status. Nothing is shown when no reversal is possible.
 */
export default function ReversalActions({ record, onReversed }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const action =
    record.settlementOption === 'pay_now' && record.status === 'paid'
      ? {
          label: 'Refund',
          url: 'refund',
          title: `Refund ${money(record.amount)} to the student's wallet?`,
          body: `Payment ${record.reference} is refunded to the student's wallet. A payment can only be refunded once.`,
          done: 'Refunded to the student wallet',
        }
      : record.settlementOption === 'next_installment' && record.status === 'outstanding'
        ? {
            label: 'Cancel charge',
            url: 'cancel',
            title: `Cancel deferred charge ${record.reference}?`,
            body: `${money(record.amount)} is removed from the next installment. The wallet is not credited.`,
            done: 'Deferred charge cancelled',
          }
        : null;
  if (!action) return null;

  const close = () => {
    setOpen(false);
    setReason('');
    setError('');
  };

  const confirm = async () => {
    setSaving(true);
    setError('');
    try {
      const { data } = await api.post(`/profile/financial-records/${record._id}/${action.url}`, { reason });
      toast(action.done);
      close();
      onReversed?.(data.record);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <span onClick={(e) => e.stopPropagation()}>
      <Button size="sm" variant="danger" onClick={() => setOpen(true)}>
        {action.label}
      </Button>
      <ConfirmDialog open={open} onClose={close} onConfirm={confirm} title={action.title} confirmLabel={action.label} loading={saving}>
        <div className="ot-col">
          <span>{action.body} The related extra hours are revoked.</span>
          {error && <Alert tone="danger">{error}</Alert>}
          <TextField label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Request cancelled by the student" />
        </div>
      </ConfirmDialog>
    </span>
  );
}
