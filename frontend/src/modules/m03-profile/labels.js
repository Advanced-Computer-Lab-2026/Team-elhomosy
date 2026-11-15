// Display labels for database values used on Module 3 pages.
export const ROLE_LABELS = { student: 'Student', advisor: 'Advisor', coordinator: 'Coordinator', admin: 'Administrator' };

// FinancialRecord (reqs 91-94, 97, 102)
export const SETTLEMENT_OPTION_LABELS = { pay_now: 'Pay now', next_installment: 'Next installment' };
export const PAYMENT_METHOD_LABELS = { wallet: 'Wallet', gateway: 'PayPal' }; // the gateway is the PayPal sandbox (req 91)
export const FINANCIAL_STATUS_LABELS = {
  pending: 'Pending',
  paid: 'Paid',
  failed: 'Failed',
  cancelled: 'Cancelled',
  outstanding: 'Outstanding', // a deferred charge is owed, never "paid"
  refunded: 'Refunded',
};
