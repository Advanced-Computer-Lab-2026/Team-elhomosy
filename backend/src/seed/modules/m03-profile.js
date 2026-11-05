import { User, WalletTransaction, ExtraHoursRequest, EXTRA_HOUR_PRICES, SETTLEMENT_STATUSES } from '../../models/index.js';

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
];

// Emails of the accounts that start deactivated (req 10).
const DEACTIVATED = ['karim.fathy@student.guc.edu.eg', 'tarek.nabil@guc.edu.eg'];

const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (n) => new Date(Date.now() - n * DAY);

/** Only touches the requests listed above, so it is safe to run twice. */
export async function seedExtraHoursRequests({ advisingStudents, courseByCode, coordinator }) {
  const studentByName = Object.fromEntries(advisingStudents.map((s) => [s.fullName, s]));

  const rows = EXTRA_HOURS_REQUESTS.map((r) => {
    const student = studentByName[r.studentName];
    const courses = r.courses.map((c) => {
      const pricePerHour = EXTRA_HOUR_PRICES[c.kind];
      return { course: courseByCode[c.code]._id, creditHours: c.creditHours, kind: c.kind, pricePerHour, subtotal: c.creditHours * pricePerHour };
    });
    const decidedAt = daysAgo(r.daysAgo);
    return {
      student: student._id,
      advisor: student.student.assignedAdvisor,
      requestDetails: r.courses.map((c) => `${c.creditHours} extra hours for ${c.code}`).join(', '),
      courses,
      amount: courses.reduce((sum, c) => sum + c.subtotal, 0),
      reference: r.reference,
      status: r.approved ? 'approved' : 'pending',
      settlementStatus: r.approved ? SETTLEMENT_STATUSES.AWAITING_CHOICE : null,
      ...(r.approved && { decision: { by: coordinator._id, at: decidedAt, note: 'Approved.' } }),
      createdAt: daysAgo(r.daysAgo + 2),
    };
  });

  await ExtraHoursRequest.deleteMany({ reference: { $in: EXTRA_HOURS_REQUESTS.map((r) => r.reference) } });
  await ExtraHoursRequest.insertMany(rows);
}

export default async function seed(ctx) {
  await User.updateMany({ email: { $in: DEACTIVATED } }, { $set: { isActive: false } });
  await seedExtraHoursRequests(ctx);

  const studentByName = Object.fromEntries(ctx.advisingStudents.map((s) => [s.fullName, s]));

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
