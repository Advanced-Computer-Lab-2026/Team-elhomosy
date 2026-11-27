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
import { extraHoursChecks, passesChecks } from '../extraHoursChecks.js';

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
 * students, as req 83 requires. Malak Hany and Seif Abdelrahman are approved. Every student's requests together stay
 * within the 3 h above the standard allowance, and every request has the term it is for (req 83).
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
  // The refund of PAY-0043-1 and the wallet payment PAY-0044-1 (the financial records above)
  'Mostafa Gamal': [
    { type: 'credit', amount: 1600, at: '2026-03-08T11:00', description: 'Refund for cancelled extra hours', record: 'PAY-0043-1', label: 'Refund of payment #PAY-0043-1' },
    { type: 'debit', amount: 800, at: '2026-03-20T12:15', description: 'Extra-hours payment', record: 'PAY-0044-1', label: 'Payment #PAY-0044-1 for EH-0044' },
  ],
  // The refund of PAY-0009-1 and the wallet payment PAY-0014-1 (the financial records above)
  'Malak Hany': [
    { type: 'credit', amount: 1600, at: '2026-03-10T10:30', description: 'Refund for cancelled extra hours', record: 'PAY-0009-1', label: 'Refund of payment #PAY-0009-1' },
    { type: 'debit', amount: 800, at: '2026-03-15T16:45', description: 'Extra-hours payment', record: 'PAY-0014-1', label: 'Payment #PAY-0014-1 for EH-0014' },
  ],
  // Req 91: enough balance to pay EH-0022 (EGP 3,000) by wallet. Malak's EGP 800 shows the "not enough balance" case.
  'Seif Abdelrahman': [
    { type: 'credit', amount: 3000, at: '2026-02-26T14:00', description: 'Refund for cancelled extra hours', record: 'PAY-0011-2', label: 'Refund of payment #PAY-0011-2' },
  ],
};

// Prices come from EXTRA_HOUR_PRICES, so the subtotals and total always follow req 83.
const EXTRA_HOURS_REQUESTS = [
  {
    reference: 'EH-0021',
    studentName: 'Malak Hany',
    approved: true,
    daysAgo: 3,
    // 3 h: Malak (semester 7, allowance 28) may add at most 3 hours (req 83)
    courses: [{ code: 'CSEN 503', creditHours: 3, kind: 'repeated' }],
  },
  {
    reference: 'EH-0022',
    studentName: 'Seif Abdelrahman',
    approved: true,
    daysAgo: 2,
    courses: [{ code: 'CSEN 501', creditHours: 3, kind: 'repeated' }],
  },
  {
    reference: 'EH-0024',
    studentName: 'Jana Tamer',
    approved: true,
    daysAgo: 8,
    // 1 h: with Module 9's EH-0013 (2 h) Jana uses exactly her 3 h above the standard allowance
    courses: [{ code: 'DMET 702', creditHours: 1, kind: 'repeated' }],
    settlement: { kind: 'deferred', daysAgo: 6 },
  },
  {
    reference: 'EH-0025',
    studentName: 'Rana Magdy',
    approved: true,
    daysAgo: 7,
    courses: [{ code: 'DMET 704', creditHours: 3, kind: 'new' }],
    // closed the PayPal checkout, then a declined card, then paid (req 93: every attempt is its own record)
    settlement: { kind: 'gateway', daysAgo: 5, attempts: ['cancelled', 'failed'] },
  },
  {
    reference: 'EH-0026',
    studentName: 'Seif Abdelrahman',
    approved: false,
    // Within the rules (the API would have accepted it), rejected for another reason, so req 95's history shows a rejection
    rejectedNote: 'Rejected: please wait until the mandatory-course removal for CSEN 403 is decided, then send the request again.',
    daysAgo: 4,
    courses: [{ code: 'CSEN 403', creditHours: 2, kind: 'repeated' }],
  },

  // ---- Spring 2025/2026 (the previous term): settled and reversed requests, so the financial records (reqs 97-102)
  // and the wallets (req 89) have a real history. They belong to the previous term, so they use none of this term's
  // extra-hours room (req 83), and each student's requests in that term stay within 3 h above the allowance.
  {
    reference: 'EH-0016',
    studentName: 'Mostafa Gamal',
    approved: true,
    past: { created: '2026-02-15', decided: '2026-02-17' },
    courses: [{ code: 'CSEN 403', creditHours: 2, kind: 'new' }],
    settlement: { kind: 'gateway', at: '2026-02-18T09:20', attempts: ['cancelled'] },
  },
  {
    reference: 'EH-0009',
    studentName: 'Malak Hany',
    approved: true,
    past: { created: '2026-02-16', decided: '2026-02-18' },
    courses: [{ code: 'DMET 702', creditHours: 2, kind: 'new' }],
    settlement: {
      kind: 'gateway',
      at: '2026-02-20T12:00',
      refund: { at: '2026-03-10T10:30', reason: 'DMET 702 moved to a slot that clashes with her tutorial, so the extra hours were cancelled.' },
    },
  },
  {
    reference: 'EH-0011',
    studentName: 'Seif Abdelrahman',
    approved: true,
    past: { created: '2026-02-17', decided: '2026-02-19' },
    courses: [{ code: 'CSEN 403', creditHours: 3, kind: 'repeated' }],
    settlement: {
      kind: 'gateway',
      at: '2026-02-21T11:00',
      attempts: ['failed'],
      refund: { at: '2026-02-26T14:00', reason: 'Seif dropped CSEN 403 before the add/drop deadline.' },
    },
  },
  {
    // created after EH-0011 was refunded, so Seif never had more than 3 extra hours active in that term
    reference: 'EH-0015',
    studentName: 'Seif Abdelrahman',
    approved: true,
    past: { created: '2026-03-01', decided: '2026-03-03' },
    courses: [{ code: 'CSEN 501', creditHours: 2, kind: 'repeated' }],
    settlement: {
      kind: 'deferred',
      at: '2026-03-04T09:00',
      installment: 'Summer 2026 installment',
      cancel: { at: '2026-04-02T13:15', reason: 'The CSEN 501 addition was never applied to his schedule, so the charge was removed from the installment.' },
    },
  },
  {
    reference: 'EH-0014',
    studentName: 'Malak Hany',
    approved: true,
    past: { created: '2026-03-12', decided: '2026-03-13' },
    courses: [{ code: 'DMET 704', creditHours: 1, kind: 'new' }],
    settlement: { kind: 'wallet', at: '2026-03-15T16:45' }, // paid from the DMET 702 refund (see the wallet below)
  },

  // ---- more of the previous term: every settlement kind on more students, so the financial records list (reqs 98-101)
  // has enough rows to search, filter and export. Each student's requests of the term stay within 3 h above the allowance
  // (a refunded or cancelled one does not count: its hours were revoked).
  {
    reference: 'EH-0041',
    studentName: 'Jana Tamer',
    approved: true,
    past: { created: '2026-02-18', decided: '2026-02-20' },
    courses: [{ code: 'DMET 704', creditHours: 2, kind: 'new' }],
    settlement: { kind: 'deferred', at: '2026-02-22T10:00', installment: 'Summer 2026 installment' },
  },
  {
    reference: 'EH-0047',
    studentName: 'Jana Tamer',
    approved: true,
    past: { created: '2026-03-02', decided: '2026-03-03' },
    courses: [{ code: 'DMET 702', creditHours: 1, kind: 'repeated' }],
    settlement: { kind: 'gateway', at: '2026-03-05T15:10', attempts: ['cancelled', 'failed'] },
  },
  {
    reference: 'EH-0042',
    studentName: 'Rana Magdy',
    approved: true,
    past: { created: '2026-02-19', decided: '2026-02-21' },
    courses: [{ code: 'DMET 704', creditHours: 3, kind: 'repeated' }],
    settlement: { kind: 'gateway', at: '2026-02-23T13:40', attempts: ['failed'] },
  },
  {
    reference: 'EH-0043',
    studentName: 'Mostafa Gamal',
    approved: true,
    past: { created: '2026-03-03', decided: '2026-03-04' },
    courses: [{ code: 'CSEN 503', creditHours: 2, kind: 'repeated' }],
    settlement: {
      kind: 'gateway',
      at: '2026-03-06T09:30',
      refund: { at: '2026-03-08T11:00', reason: 'Mostafa dropped CSEN 503 before the add/drop deadline.' },
    },
  },
  {
    reference: 'EH-0044',
    studentName: 'Mostafa Gamal',
    approved: true,
    past: { created: '2026-03-15', decided: '2026-03-16' },
    courses: [{ code: 'CSEN 605', creditHours: 1, kind: 'new' }],
    settlement: { kind: 'wallet', at: '2026-03-20T12:15' }, // paid from the CSEN 503 refund (see the wallet below)
  },
  {
    reference: 'EH-0045',
    studentName: 'Seif Abdelrahman',
    approved: true,
    past: { created: '2026-03-10', decided: '2026-03-11' },
    courses: [{ code: 'CSEN 605', creditHours: 2, kind: 'new' }],
    settlement: { kind: 'gateway', at: '2026-03-12T10:20' },
  },
  {
    reference: 'EH-0046',
    studentName: 'Malak Hany',
    approved: true,
    past: { created: '2026-03-18', decided: '2026-03-19' },
    courses: [{ code: 'DMET 706', creditHours: 2, kind: 'new' }],
    settlement: { kind: 'deferred', at: '2026-03-21T09:45', installment: 'Summer 2026 installment' },
  },

  // ---- this term: requests still waiting for the Coordinator (approve, reject or withdraw them live, reqs 87, 96).
  // Rana is graduating within the year (her plan is Accepted), so she may go up to 34 h.
  {
    reference: 'EH-0048',
    studentName: 'Mostafa Gamal',
    daysAgo: 1,
    courses: [{ code: 'CSEN 605', creditHours: 2, kind: 'new' }],
  },
  {
    reference: 'EH-0049',
    studentName: 'Rana Magdy',
    daysAgo: 1,
    courses: [{ code: 'DMET 706', creditHours: 2, kind: 'new' }],
    graduatingWithinYear: true,
  },
];

// The references above, for scripts/resetExtraHours.js (it only resets requests this file can re-create).
export const SEEDED_EXTRA_HOURS_REFERENCES = EXTRA_HOURS_REQUESTS.map((r) => r.reference);

// Emails of the accounts that start deactivated (req 10).
const DEACTIVATED = ['karim.fathy@student.guc.edu.eg', 'tarek.nabil@guc.edu.eg'];

const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (n) => new Date(Date.now() - n * DAY);
// a settlement happens `daysAgo` days ago (this term) or on a fixed date (`at`, the previous term)
const settledDate = (st) => (st.at ? new Date(st.at) : daysAgo(st.daysAgo));

/**
 * Only touches the requests listed above, so it is safe to run twice.
 * `only` limits it to some references, e.g. ['EH-0026'], so the others (and their test changes) are left alone.
 */
export async function seedExtraHoursRequests({ advisingStudents, courseByCode, coordinator, terms = [], only }) {
  const previousTerm = terms.find((t) => !t.isCurrent) ?? null;
  const currentTerm = terms.find((t) => t.isCurrent) ?? null;
  const studentByName = Object.fromEntries(advisingStudents.map((s) => [s.fullName, s]));
  const list = only ? EXTRA_HOURS_REQUESTS.filter((r) => only.includes(r.reference)) : EXTRA_HOURS_REQUESTS;

  const rows = list.map((r) => {
    const student = studentByName[r.studentName];
    const courses = r.courses.map((c) => {
      const pricePerHour = EXTRA_HOUR_PRICES[c.kind];
      return { course: courseByCode[c.code]._id, creditHours: c.creditHours, kind: c.kind, pricePerHour, subtotal: c.creditHours * pricePerHour };
    });
    const decidedAt = r.past ? new Date(r.past.decided) : daysAgo(r.daysAgo);
    const st = r.settlement;
    const settledAt = st && settledDate(st);
    const settled =
      st &&
      (st.kind === 'deferred'
        ? { settlementOption: SETTLEMENT_OPTIONS.NEXT_INSTALLMENT, settlementStatus: st.cancel ? SETTLEMENT_STATUSES.CANCELLED : SETTLEMENT_STATUSES.DEFERRED }
        : { status: 'paid', settlementOption: SETTLEMENT_OPTIONS.PAY_NOW, settlementStatus: st.refund ? SETTLEMENT_STATUSES.REFUNDED : SETTLEMENT_STATUSES.PAID });
    // a refund or a cancellation revokes the hours (req 102), like the API's revokeRequest
    const revoked = Boolean(st?.refund || st?.cancel);
    // Req 84: the eligibility checks the API saves on every request (same rules as the API, req 83)
    const checks = extraHoursChecks(student, r.courses.reduce((sum, c) => sum + c.creditHours, 0), { graduatingWithinYear: Boolean(r.graduatingWithinYear) });
    if (!passesChecks(checks)) console.warn(`  ! Module 3 seed: ${r.reference} breaks the req 83 limits`);
    return {
      student: student._id,
      advisor: student.student.assignedAdvisor,
      checks,
      requestDetails: r.courses.map((c) => `${c.creditHours} extra ${c.creditHours === 1 ? 'hour' : 'hours'} for ${c.code}`).join(', '),
      courses,
      amount: courses.reduce((sum, c) => sum + c.subtotal, 0),
      reference: r.reference,
      status: r.approved ? 'approved' : r.rejectedNote ? 'rejected' : 'pending',
      settlementStatus: r.approved ? SETTLEMENT_STATUSES.AWAITING_CHOICE : null,
      ...((r.approved || r.rejectedNote) && {
        decision: { by: coordinator._id, at: decidedAt, note: r.approved ? 'Approved.' : r.rejectedNote },
      }),
      ...(settled && { ...settled, activatedAt: revoked ? null : settledAt }),
      ...(r.past ? previousTerm && { term: previousTerm._id } : currentTerm && { term: currentTerm._id }),
      createdAt: r.past ? new Date(r.past.created) : daysAgo(r.daysAgo + 2),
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
    const st = r.settlement;
    const at = settledDate(st);
    const base = { request: request._id, student: request.student, amount: request.amount };
    const number = r.reference.slice(3); // EH-0024 -> 0024
    // the Coordinator's refund or cancellation (req 102), as the API's claimReversal saves it
    const reversed = (rec, kind, x, toStatus) => ({
      ...rec,
      status: toStatus,
      reversal: { kind, by: coordinator._id, at: new Date(x.at), reason: x.reason },
      history: [...rec.history, { status: toStatus, at: new Date(x.at), by: coordinator._id, note: x.reason }],
    });

    if (st.kind === 'deferred') {
      const charge = {
        ...base,
        settlementOption: SETTLEMENT_OPTIONS.NEXT_INSTALLMENT,
        status: FINANCIAL_STATUSES.OUTSTANDING,
        reference: `DEF-${number}`,
        installment: { label: st.installment ?? 'Spring 2026/2027 installment' },
        confirmedAt: at,
        history: [{ status: FINANCIAL_STATUSES.OUTSTANDING, at, by: request.student }],
        createdAt: at,
      };
      records.push(st.cancel ? reversed(charge, 'cancellation', st.cancel, FINANCIAL_STATUSES.CANCELLED) : charge);
      continue;
    }

    // earlier gateway attempts (req 93), an hour apart, before the one that paid
    const attempts = st.attempts ?? [];
    attempts.forEach((kind, i) => {
      const t = new Date(at.getTime() - (attempts.length - i) * 60 * 60 * 1000);
      const failed = kind === 'failed';
      records.push({
        ...base,
        settlementOption: SETTLEMENT_OPTIONS.PAY_NOW,
        method: PAYMENT_METHODS.GATEWAY,
        status: failed ? FINANCIAL_STATUSES.FAILED : FINANCIAL_STATUSES.CANCELLED,
        reference: `PAY-${number}-${i + 1}`,
        gatewayTransactionId: failed ? `test_seed_${number}_${i + 1}` : null, // a closed checkout never reaches a transaction
        history: [
          { status: FINANCIAL_STATUSES.PENDING, at: t, by: request.student },
          failed
            ? { status: FINANCIAL_STATUSES.FAILED, at: t, note: 'Card declined (sandbox)' }
            : { status: FINANCIAL_STATUSES.CANCELLED, at: t, by: request.student, note: 'Checkout closed on PayPal' },
        ],
        createdAt: t,
      });
    });

    const n = attempts.length + 1;
    const wallet = st.kind === 'wallet';
    const paid = {
      ...base,
      settlementOption: SETTLEMENT_OPTIONS.PAY_NOW,
      method: wallet ? PAYMENT_METHODS.WALLET : PAYMENT_METHODS.GATEWAY,
      status: FINANCIAL_STATUSES.PAID,
      reference: `PAY-${number}-${n}`,
      gatewayTransactionId: wallet ? null : `test_seed_${number}_${n}`,
      paidAt: at,
      history: wallet
        ? [{ status: FINANCIAL_STATUSES.PAID, at, by: request.student }]
        : [
            { status: FINANCIAL_STATUSES.PENDING, at, by: request.student },
            { status: FINANCIAL_STATUSES.PAID, at },
          ],
      createdAt: at,
    };
    records.push(st.refund ? reversed(paid, 'refund', st.refund, FINANCIAL_STATUSES.REFUNDED) : paid);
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
  // the financial records the wallet rows point to (seeded just before by seedExtraHoursRequests)
  const linked = Object.values(WALLET_HISTORY).flat().map((t) => t.record).filter(Boolean);
  const recordIds = Object.fromEntries(
    (await FinancialRecord.find({ reference: { $in: linked } }).select('reference').lean()).map((f) => [f.reference, f._id])
  );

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
        // linked to its financial record like the API does (kind FinancialRecord), or the older free label
        reference: t.record ? { kind: 'FinancialRecord', id: recordIds[t.record] ?? null, label: t.label } : t.reference,
        createdAt: t.at ? new Date(t.at) : daysAgo(t.daysAgo),
      };
    });

    await WalletTransaction.deleteMany({ student: student._id }); // safe to run twice
    const inserted = await WalletTransaction.insertMany(rows);
    // a refund points back to the wallet credit it made (req 102)
    for (const [i, t] of history.entries()) {
      if (t.record && t.type === 'credit' && recordIds[t.record]) {
        await FinancialRecord.updateOne({ _id: recordIds[t.record] }, { $set: { 'reversal.walletTransaction': inserted[i]._id } });
      }
    }
    await User.updateOne({ _id: student._id }, { $set: { 'student.walletBalance': balance } });
  }
}
