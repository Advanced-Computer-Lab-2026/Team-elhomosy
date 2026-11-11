/** Labels and colours for extra-hours requests (reqs 83-87, 96). */

export const money = (n) => `EGP ${Number(n ?? 0).toLocaleString('en-US')}`;
export const formatDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

// The Coordinator's decision
export const DECISION_TONE = { Pending: 'warning', Approved: 'success', Rejected: 'danger', Withdrawn: 'neutral' };
export const DECISIONS = [
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'withdrawn', label: 'Withdrawn' },
];

// The student's settlement (Module 3)
const OPTION_LABEL = { pay_now: 'Pay now', next_installment: 'Next installment', wallet: 'Wallet', cash: 'Cash' };
export const settlementOptionLabel = (o) => (o ? OPTION_LABEL[o] ?? o : 'Not chosen');
export const SETTLEMENT_TONE = {
  'Awaiting Payment Choice': 'warning',
  Paid: 'success',
  'Deferred to Next Installment': 'info',
  Failed: 'danger',
  Cancelled: 'neutral',
  Refunded: 'neutral',
};

export const KIND_LABEL = { repeated: 'Repeated', new: 'New' };
