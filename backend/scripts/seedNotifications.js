/**
 * Adds Module 2's sample notifications (req 5) to every account that has NONE, without wiping anything:
 *
 *   npm run seed:notifications
 *
 * Safe on the shared database: users who already have notifications (seeded or real) are left untouched,
 * and running it twice adds nothing the second time. `npm run seed` still creates them for everyone.
 */
import { connectDB, disconnectDB } from '../src/config/db.js';
import { User, Notification, Term } from '../src/models/index.js';
import { buildNotifications } from '../src/seed/modules/m02-notifications.js';

await connectDB();
try {
  const [everyone, currentTerm, withNotifications] = await Promise.all([
    User.find({}),
    Term.findOne({ isCurrent: true }),
    Notification.distinct('user'),
  ]);
  const has = new Set(withNotifications.map(String));
  const rows = (await buildNotifications(currentTerm, everyone)).filter((r) => !has.has(String(r.user)));

  if (rows.length) await Notification.insertMany(rows);
  const users = new Set(rows.map((r) => String(r.user))).size;
  console.log(`Added ${rows.length} notifications (${rows.filter((r) => !r.isRead).length} unread) for ${users} accounts.`);
  console.log(`Skipped ${has.size} accounts that already had notifications.`);
} finally {
  await disconnectDB();
}
