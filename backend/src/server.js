
import { env } from './config/env.js';
import dns from "node:dns";

if (process.env.DNS_SERVERS) {
  dns.setServers(process.env.DNS_SERVERS.split(",").map((s) => s.trim()));
}
import { connectDB } from './config/db.js';
import app from './app.js';


try {
  await connectDB();
  app.listen(env.PORT, () => console.log(`API running on http://localhost:${env.PORT}/api`));
} catch (err) {
  console.error('Failed to start server:', err.message);
  process.exit(1);
}
