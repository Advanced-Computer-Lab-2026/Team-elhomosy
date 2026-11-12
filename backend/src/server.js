
import { env } from './config/env.js';
import dns from "node:dns";

if (process.env.DNS_SERVERS) {
  dns.setServers(process.env.DNS_SERVERS.split(",").map((s) => s.trim()));
}
import { connectDB } from './config/db.js';
import app from './app.js';
import { startProbationWarningJob } from './services/probationWarnings.js';
import { startDeadlineReminderJob } from './services/deadlineReminders.js';


try {
  await connectDB();
  app.listen(env.PORT, () => console.log(`API running on http://localhost:${env.PORT}/api`));
  startProbationWarningJob(); // Module 2, req 118
  startDeadlineReminderJob(); // Module 2, req 121
} catch (err) {
  console.error('Failed to start server:', err.message);
  process.exit(1);
}
