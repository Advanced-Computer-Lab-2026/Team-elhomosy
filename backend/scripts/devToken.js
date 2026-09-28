/**
 * DEV ONLY: print a login token for any seeded user, so you can test your routes in
 * Postman before Module 1's login page is finished.
 *
 *   npm run token -- coordinator@guc.edu.eg
 *
 * In Postman: Authorization tab -> Bearer Token -> paste it.
 */
import { connectDB, disconnectDB } from '../src/config/db.js';
import { User } from '../src/models/User.js';
import { signToken } from '../src/utils/token.js';

const email = process.argv[2];
if (!email) {
  console.log('Usage: npm run token -- <email>');
  process.exit(1);
}

await connectDB();
const user = await User.findOne({ email: email.toLowerCase() });
if (!user) {
  console.log(`No user with email ${email}. Did you run "npm run seed"?`);
} else {
  console.log(`\n${user.fullName} (${user.role})\n\n${signToken(user)}\n`);
}
await disconnectDB();
