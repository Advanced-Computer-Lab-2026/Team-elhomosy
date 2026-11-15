import {
  User,
  WalletTransaction,
  ExtraHoursRequest,
  FinancialRecord,
  EXTRA_HOUR_PRICES,
  SETTLEMENT_STATUSES,
  SETTLEMENT_OPTIONS,
  PAYMENT_METHODS,
  FINANCIAL_STATUSES,
} from '../../models/index.js';

/**
 * Seed data for Profile, Accounts & Wallet. Only this module's owner edits this file.
 * ctx = { users, advisors, advisingStudents, normalStudents, admin, coordinator, courses, courseByCode, terms, currentTerm }
 *
 * Req 89: wallet history for two advising students. Every other advising student keeps an empty
 * wallet (balance 0, "No transactions yet") so the empty state can be shown too.
 *
 * Req 10: two DEACTIVATED accounts, so the demo can show that they cannot log in, the Account status filter and
 * re-activating them from User accounts:
 *  - Karim Fathy (normal student, 7DMET2)
 *  - Dr. Tarek Nabil (advisor NOT in the advising system: adding him fails with "account is deactivated", req 11)
 *
 * Reqs 88, 90, 92: extra-hours requests until Module 8's approval (req 87) creates real ones. Only non-probation
 * students, as req 83 requires. Malak Hany and Seif Abdelrahman are approved; Jana Tamer's is pending, so it stays hidden.
 *
 * Req 97: two requests that are already settled, so the payment history has data:
 *  - EH-0024 Jana Tamer: deferred to the next installment (outstanding deferred charge)
 *  - EH-0025 Rana Magdy: a failed sandbox-gateway attempt, then a successful one (paid)
 *
 * Req 95: EH-0026 Seif Abdelrahman, rejected by the Coordinator with a note, so the decision history shows a rejection.
 */

// Student full name -> wallet history, oldest first. credit = refund, debit = payment (EGP).
const WALLET_HISTORY = {
  'Youssef Ibrahim': [
    { type: 'credit', amount: 3000, daysAgo: 40, description: 'Refund for cancelled extra hours', reference: { kind: 'ExtraHoursRequest', label: 'Extra-hours request #EH-0007' } },
    { type: 'debit', amount: 1200, daysAgo: 25, description: 'Extra-hours payment', reference: { kind: 'Payment', label: 'Payment #PAY-0031' } },
    { type: 'credit', amount: 500, daysAgo: 6, description: 'Refund for cancelled extra hours', reference: { kind: 'ExtraHoursRequest', label: 'Extra-hours request #EH-0012' } },
  ],
  'Malak Hany': [
    { type: 'credit', amount: 1500, daysAgo: 30, description: 'Refund for cancelled extra hours', reference: { kind: 'ExtraHoursRequest', label: 'Extra-hours request #EH-0009' } },
    { type: 'debit', amount: 800, daysAgo: 12, description: 'Extra-hours payment', reference: { kind: 'Payment', label: 'Payment #PAY-0044' } },
  ],
  // Req 91: enough balance to pay EH-0022 (EGP 3,000) by wallet. Malak's EGP 700 shows the "not enough balance" case.
  'Seif Abdelrahman': [
    { type: 'credit', amount: 4000, daysAgo: 35, description: 'Refund for cancelled extra hours', reference: { kind: 'ExtraHoursRequest', label: 'Extra-hours request #EH-0011' } },
  ],
};

// Prices come from EXTRA_HOUR_PRICES, so the subtotals and total always follow req 83.
const EXTRA_HOURS_REQUESTS = [
  {
    reference: 'EH-0021',
    studentName: 'Malak Hany',
    approved: true,
    daysAgo: 3,
    courses: [
      { code: 'CSEN 503', creditHours: 4, kind: 'repeated' },
      { code: 'DMET 704', creditHours: 2, kind: 'new' },
    ],
  },
  {
    reference: 'EH-0022',
    studentName: 'Seif Abdelrahman',
    approved: true,
    daysAgo: 2,
    courses: [{ code: 'CSEN 501', creditHours: 3, kind: 'repeated' }],
  },
  {
    reference: 'EH-0023',
    studentName: 'Jana Tamer',
    approved: false,
    daysAgo: 1,
    courses: [{ code: 'DMET 703', creditHours: 2, kind: 'new' }],
  },
  {
    reference: 'EH-0024',
    studentName: 'Jana Tamer',
    approved: true,
    daysAgo: 8,
    courses: [{ code: 'DMET 702', creditHours: 3, kind: 'repeated' }],
    settlement: { kind: 'deferred', daysAgo: 6 },
  },
  {
    reference: 'EH-0025',
    studentName: 'Rana Magdy',
    approved: true,
    daysAgo: 7,
    courses: [{ code: 'DMET 704', creditHours: 3, kind: 'new' }],
    settlement: { kind: 'gateway', daysAgo: 5 },
  },
  {
    reference: 'EH-0026',
    studentName: 'Seif Abdelrahman',
    approved: false,
    rejectedNote:
      'Rejected: Seif does not graduate within one year, so at most 3 hours above the standard allowance can be added (req 83). Please request 3 hours or fewer.',
    daysAgo: 4,
    courses: [
      { code: 'CSEN 502', creditHours: 2, kind: 'new' },
      { code: 'CSEN 403', creditHours: 3, kind: 'repeated' },
    ],
  },
];

// Emails of the accounts that start deactivated (req 10).
const DEACTIVATED = ['karim.fathy@student.guc.edu.eg', 'tarek.nabil@guc.edu.eg'];

const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (n) => new Date(Date.now() - n * DAY);

/**
 * Only touches the requests listed above, so it is safe to run twice.
 * `only` limits it to some references, e.g. ['EH-0026'], so the others (and their test changes) are left alone.
 */
export async function seedExtraHoursRequests({ advisingStudents, courseByCode, coordinator, only }) {
  const studentByName = Object.fromEntries(advisingStudents.map((s) => [s.fullName, s]));
  const list = only ? EXTRA_HOURS_REQUESTS.filter((r) => only.includes(r.reference)) : EXTRA_HOURS_REQUESTS;

  const rows = list.map((r) => {
    const student = studentByName[r.studentName];
    const courses = r.courses.map((c) => {
      const pricePerHour = EXTRA_HOUR_PRICES[c.kind];
      return { course: courseByCode[c.code]._id, creditHours: c.creditHours, kind: c.kind, pricePerHour, subtotal: c.creditHours * pricePerHour };
    });
    const decidedAt = daysAgo(r.daysAgo);
    const settledAt = r.settlement && daysAgo(r.settlement.daysAgo);
    const settled = {
      deferred: { settlementOption: SETTLEMENT_OPTIONS.NEXT_INSTALLMENT, settlementStatus: SETTLEMENT_STATUSES.DEFERRED },
      gateway: { status: 'paid', settlementOption: SETTLEMENT_OPTIONS.PAY_NOW, settlementStatus: SETTLEMENT_STATUSES.PAID },
    }[r.settlement?.kind];
    return {
      student: student._id,
      advisor: student.student.assignedAdvisor,
      requestDetails: r.courses.map((c) => `${c.creditHours} extra hours for ${c.code}`).join(', '),
      courses,
      amount: courses.reduce((sum, c) => sum + c.subtotal, 0),
      reference: r.reference,
      status: r.approved ? 'approved' : r.rejectedNote ? 'rejected' : 'pending',
      settlementStatus: r.approved ? SETTLEMENT_STATUSES.AWAITING_CHOICE : null,
      ...((r.approved || r.rejectedNote) && {
        decision: { by: coordinator._id, at: decidedAt, note: r.approved ? 'Approved.' : r.rejectedNote },
      }),
      ...(settled && { ...settled, activatedAt: settledAt }),
      createdAt: daysAgo(r.daysAgo + 2),
    };
  });

  // Remove the earlier copies of these requests and their financial records first.
  const references = list.map((r) => r.reference);
  const old = await ExtraHoursRequest.find({ reference: { $in: references } }).select('_id').lean();
  await FinancialRecord.deleteMany({ request: { $in: old.map((r) => r._id) } });
  await ExtraHoursRequest.deleteMany({ reference: { $in: references } });
  const inserted = await ExtraHoursRequest.insertMany(rows);

  // Req 97: the financial records of the settled requests
  const records = [];
  for (const r of list.filter((x) => x.settlement)) {
    const request = inserted.find((x) => x.reference === r.reference);
    const at = daysAgo(r.settlement.daysAgo);
    const base = { request: request._id, student: request.student, amount: request.amount };
    const number = r.reference.slice(3); // EH-0024 -> 0024

    if (r.settlement.kind === 'deferred') {
      records.push({
        ...base,
        settlementOption: SETTLEMENT_OPTIONS.NEXT_INSTALLMENT,
        status: FINANCIAL_STATUSES.OUTSTANDING,
        reference: `DEF-${number}`,
        installment: { label: 'Spring 2026/2027 installment' },
        confirmedAt: at,
        history: [{ status: FINANCIAL_STATUSES.OUTSTANDING, at, by: request.student }],
        createdAt: at,
      });
    } else {
      const failedAt = new Date(at.getTime() - 60 * 60 * 1000); // an hour before the successful attempt
      const gateway = { ...base, settlementOption: SETTLEMENT_OPTIONS.PAY_NOW, method: PAYMENT_METHODS.GATEWAY };
      records.push(
        {
          ...gateway,
          status: FINANCIAL_STATUSES.FAILED,
          reference: `PAY-${number}-1`,
          gatewayTransactionId: `test_seed_${number}_1`,
          history: [
            { status: FINANCIAL_STATUSES.PENDING, at: failedAt, by: request.student },
            { status: FINANCIAL_STATUSES.FAILED, at: failedAt, note: 'Card declined (sandbox)' },
          ],
          createdAt: failedAt,
        },
        {
          ...gateway,
          status: FINANCIAL_STATUSES.PAID,
          reference: `PAY-${number}-2`,
          gatewayTransactionId: `test_seed_${number}_2`,
          paidAt: at,
          history: [
            { status: FINANCIAL_STATUSES.PENDING, at, by: request.student },
            { status: FINANCIAL_STATUSES.PAID, at },
          ],
          createdAt: at,
        }
      );
    }
  }
  await FinancialRecord.insertMany(records);
}

export default async function seed(ctx) {
  await User.updateMany({ email: { $in: DEACTIVATED } }, { $set: { isActive: false } });
  await seedExtraHoursRequests(ctx);
  await seedWallets(ctx);
}

/** Req 89: replaces the wallet history and balance of the students listed above only. */
export async function seedWallets({ advisingStudents }) {
  const studentByName = Object.fromEntries(advisingStudents.map((s) => [s.fullName, s]));

  for (const [name, history] of Object.entries(WALLET_HISTORY)) {
    const student = studentByName[name];
    if (!student) continue;

    // Each row stores the balance right after it, so the history always adds up to the current balance.
    let balance = 0;
    const rows = history.map((t) => {
      balance += t.type === 'credit' ? t.amount : -t.amount;
      return {
        student: student._id,
        type: t.type,
        amount: t.amount,
        balanceAfter: balance,
        description: t.description,
        reference: t.reference,
        createdAt: daysAgo(t.daysAgo),
      };
    });

    await WalletTransaction.deleteMany({ student: student._id }); // safe to run twice
    await WalletTransaction.insertMany(rows);
    await User.updateOne({ _id: student._id }, { $set: { 'student.walletBalance': balance } });
  }
}
