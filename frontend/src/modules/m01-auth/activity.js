/** Stored action -> label. 'Processed' and 'Reopened' already have colours in config/statusTones.js. */
export const ACTION_LABELS = { processed: 'Processed', reopened: 'Reopened', back_to_draft: 'Back to draft', extra_hours_removed: 'Extra hours removed' };

/** Database role -> label shown in the history. */
export const ROLE_LABELS = { student: 'Student', advisor: 'Advisor', coordinator: 'Coordinator', admin: 'Administrator' };

/** "4 Nov 2026, 14:05" ("—" when empty). */
export function formatDateTime(value) {
  if (!value) return '—';
  return new Date(value).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' , timeZone: 'Africa/Cairo' });
}

/** The URL keeps plain dates (YYYY-MM-DD); the API gets the start / end of those LOCAL days, so "to" is inclusive. */
export function withDayBounds(queryString) {
  const p = new URLSearchParams(queryString);
  const from = p.get('from');
  const to = p.get('to');
  if (from) p.set('from', new Date(`${from}T00:00:00`).toISOString());
  if (to) p.set('to', new Date(`${to}T23:59:59.999`).toISOString());
  return p.toString();
}

/** Student type -> label (pending-work dashboard, req 122). */
export const STUDENT_TYPE_LABELS = { normal: 'Normal', advising: 'Advising' };

/** Financial records (req 127): same labels as the Financial Records page. */
export const SETTLEMENT_LABELS = { pay_now: 'Immediate payment', next_installment: 'Deferred to next installment' };
export const FINANCIAL_STATUS_LABELS = {
  pending: 'Pending',
  paid: 'Paid',
  failed: 'Failed',
  cancelled: 'Cancelled',
  outstanding: 'Outstanding',
  refunded: 'Refunded',
};

/** "EGP 4,000" */
export { formatMoney as money } from '../../utils/format';
