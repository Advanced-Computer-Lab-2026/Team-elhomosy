/**
 * Module 3 test helper: puts seeded extra-hours requests back the way `npm run seed` creates them, without wiping
 * anything else. Use it after testing a payment (reqs 90-93) so the request can be paid again:
 *
 *   node scripts/resetExtraHours.js EH-0021
 *   node scripts/resetExtraHours.js EH-0021 EH-0022
 *
 * For each reference it deletes the request's financial records (payments, failed/cancelled attempts, deferred
 * charges) and the "Payment received" notifications they sent, then re-creates the request from
 * src/seed/modules/m03-profile.js. It shows what will change and only writes after you type "yes".
 *
 * Wallets are NOT touched. A card (PayPal) payment or a deferral never changes the wallet, so those reset cleanly.
 * If a request was paid FROM THE WALLET, the script stops: the wallet debit and balance would no longer match.
 */
import readline from 'node:readline/promises';
import mongoose from 'mongoose';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { User, Course, Term, ExtraHoursRequest, FinancialRecord, Notification } from '../src/models/index.js';
import { seedExtraHoursRequests, SEEDED_EXTRA_HOURS_REFERENCES } from '../src/seed/modules/m03-profile.js';

const references = process.argv.slice(2).map((r) => r.toUpperCase());
if (!references.length) {
  console.log('Usage: node scripts/resetExtraHours.js EH-0021 [EH-0022 ...]');
  process.exit(1);
}
const unknown = references.filter((r) => !SEEDED_EXTRA_HOURS_REFERENCES.includes(r));
if (unknown.length) {
  console.log(`Not a seeded request: ${unknown.join(', ')}. Seeded ones: ${SEEDED_EXTRA_HOURS_REFERENCES.join(', ')}`);
  process.exit(1);
}

await connectDB();
try {
  const requests = await ExtraHoursRequest.find({ reference: { $in: references } })
    .populate('student', 'fullName')
    .select('reference student status settlementStatus')
    .lean();
  const records = await FinancialRecord.find({ request: { $in: requests.map((r) => r._id) } })
    .select('request reference method status gatewayTransactionId')
    .lean();

  // A wallet payment also moved money in the wallet; resetting only the request would leave the wallet wrong.
  const walletPaid = records.filter((f) => f.method === 'wallet' && ['paid', 'refunded'].includes(f.status));
  if (walletPaid.length) {
    console.log(`Stopped: ${walletPaid.map((f) => f.reference).join(', ')} was paid from the wallet. Resetting it would leave the wallet balance wrong.`);
    process.exitCode = 1;
  } else {
    // The "Payment received" notification names the PayPal transaction id or our payment reference in its details.
    const ids = records.flatMap((f) => [f.reference, f.gatewayTransactionId]).filter(Boolean);
    const notifications = ids.length
      ? await Notification.find({
          user: { $in: requests.map((r) => r.student?._id).filter(Boolean) },
          type: 'payment_completed',
          details: { $regex: ids.map((id) => id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') },
        })
          .select('_id')
          .lean()
      : [];

    console.log(`\nDatabase: ${mongoose.connection.host}/${mongoose.connection.name}`);
    for (const ref of references) {
      const r = requests.find((x) => x.reference === ref);
      const mine = records.filter((f) => r && String(f.request) === String(r._id));
      console.log(`\n${ref}${r ? ` (${r.student?.fullName ?? 'unknown student'})` : ''}`);
      console.log(`  now:   ${r ? `${r.status}, ${r.settlementStatus ?? 'no settlement'}` : 'missing'}`);
      console.log(`  after: as seeded (approved requests go back to Awaiting Payment Choice)`);
      console.log(`  deletes ${mine.length} financial record(s)${mine.length ? `: ${mine.map((f) => `${f.reference} ${f.method ?? ''} ${f.status}`.replace(/\s+/g, ' ')).join(', ')}` : ''}`);
    }
    console.log(`\nAlso deletes ${notifications.length} "Payment received" notification(s). Wallets are not changed.`);

    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const answer = (await rl.question('\nType "yes" to reset: ')).trim().toLowerCase();
    rl.close();

    if (answer !== 'yes') {
      console.log('Nothing changed.');
    } else {
      const [advisingStudents, courses, terms, coordinator] = await Promise.all([
        User.find({ role: 'student', 'student.studentType': 'advising' }),
        Course.find({}),
        Term.find({}),
        User.findOne({ role: 'coordinator' }),
      ]);
      const courseByCode = Object.fromEntries(courses.map((c) => [c.code, c]));

      await Notification.deleteMany({ _id: { $in: notifications.map((n) => n._id) } });
      await seedExtraHoursRequests({ advisingStudents, courseByCode, coordinator, terms, only: references });
      console.log(`Reset ${references.join(', ')}.`);
    }
  }
} finally {
  await disconnectDB();
}
