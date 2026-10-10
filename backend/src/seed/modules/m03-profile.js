import { User, WalletTransaction } from '../../models/index.js';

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

// Emails of the accounts that start deactivated (req 10).
const DEACTIVATED = ['karim.fathy@student.guc.edu.eg', 'tarek.nabil@guc.edu.eg'];

const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (n) => new Date(Date.now() - n * DAY);

export default async function seed(ctx) {
  await User.updateMany({ email: { $in: DEACTIVATED } }, { $set: { isActive: false } });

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
