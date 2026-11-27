/** Labels and colours for extra hours requests (reqs 83-87, 96). */
import { toneForStatus } from '../../config/statusTones';


export const formatDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' , timeZone: 'Africa/Cairo' }) : '—');

// The Coordinator's decision
// every status colour comes from config/statusTones.js (UI audit C1)
const tonesOf = (names) => Object.fromEntries(names.map((n) => [n, toneForStatus(n)]));
export const DECISION_TONE = tonesOf(['Pending', 'Approved', 'Rejected', 'Withdrawn']);
export const DECISIONS = [
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'withdrawn', label: 'Withdrawn' },
];

// The student's settlement (Module 3)
const OPTION_LABEL = { pay_now: 'Pay now', next_installment: 'Next installment', wallet: 'Wallet', cash: 'Cash' };
export const settlementOptionLabel = (o) => (o ? OPTION_LABEL[o] ?? o : 'Not chosen');
export const SETTLEMENT_TONE = tonesOf(['Awaiting Payment Choice', 'Paid', 'Deferred to Next Installment', 'Failed', 'Cancelled', 'Refunded']);

export const KIND_LABEL = { repeated: 'Repeated', new: 'New' };
export { formatMoney as money } from '../../utils/format';
