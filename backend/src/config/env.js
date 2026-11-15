import dotenv from 'dotenv';

dotenv.config({ quiet: true });

const required = ['MONGO_URI', 'JWT_SECRET'];
for (const key of required) {
  if (!process.env[key]) {
    console.error(`Missing required environment variable: ${key}. Did you copy .env.example to .env?`);
    process.exit(1);
  }
}

// Import this object instead of reading process.env all over the code.
export const env = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: Number(process.env.PORT) || 5000,
  CLIENT_URL: process.env.CLIENT_URL || 'http://localhost:5173',
  MONGO_URI: process.env.MONGO_URI,
  JWT_SECRET: process.env.JWT_SECRET,
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '1d',
  COOKIE_NAME: process.env.COOKIE_NAME || 'token',
  SMTP_HOST: process.env.SMTP_HOST || '',
  SMTP_PORT: Number(process.env.SMTP_PORT) || 587,
  SMTP_SECURE: process.env.SMTP_SECURE === 'true',
  SMTP_USER: process.env.SMTP_USER || '',
  SMTP_PASS: process.env.SMTP_PASS || '',
  EMAIL_FROM: process.env.EMAIL_FROM || 'GUC Scheduling <no-reply@guc-scheduling.local>',
  OTP_EXPIRES_MINUTES: Number(process.env.OTP_EXPIRES_MINUTES) || 10,
  EMAIL_REDIRECT_TO: process.env.EMAIL_REDIRECT_TO || '', // Module 2: demo only, see .env.example
  SEED_PASSWORD: process.env.SEED_PASSWORD || 'Password123!',
  // Module 2, req 116: Google Calendar OAuth app (see .env.example). Empty = calendar sync is switched off.
  GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID || '',
  GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET || '',
  GOOGLE_REDIRECT_URI:
    process.env.GOOGLE_REDIRECT_URI ||
    `http://localhost:${Number(process.env.PORT) || 5000}/api/notifications/calendar/google/callback`,
  // Module 2, req 118: hours between automatic probation-warning checks. 0 = only check when the server starts.
  PROBATION_CHECK_HOURS: Number(process.env.PROBATION_CHECK_HOURS ?? 6),
  // Module 2, req 121: days before the advising deadline when Advisors and the Coordinator get a reminder,
  // and hours between automatic checks (0 = only check when the server starts).
  ADVISING_REMINDER_DAYS: (process.env.ADVISING_REMINDER_DAYS || '30,14,7,3,1')
    .split(',')
    .map(Number)
    .filter((n) => Number.isInteger(n) && n > 0)
    .sort((a, b) => a - b),
  DEADLINE_REMINDER_CHECK_HOURS: Number(process.env.DEADLINE_REMINDER_CHECK_HOURS ?? 6),
  // Module 3, reqs 91 and 93: PayPal sandbox (see .env.example). Empty = card payments are switched off.
  PAYPAL_CLIENT_ID: process.env.PAYPAL_CLIENT_ID || '',
  PAYPAL_CLIENT_SECRET: process.env.PAYPAL_CLIENT_SECRET || '',
  PAYPAL_API_BASE: process.env.PAYPAL_API_BASE || 'https://api-m.sandbox.paypal.com',
  EGP_PER_USD: Number(process.env.EGP_PER_USD) || 50,
};

export const isProd = env.NODE_ENV === 'production';
