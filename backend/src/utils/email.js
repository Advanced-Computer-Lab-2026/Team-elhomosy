import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

/**
 * Shared email helper (owned by Module 2, used by Module 5 for req 13 and others later).
 * If SMTP isn't configured in .env, the email is printed to the terminal instead,
 * so everyone can develop without real credentials.
 *
 *   await sendEmail({ to: 'x@guc.edu.eg', subject: 'Hi', html: '<p>Hello</p>' });
 */
let transporter = null;

function getTransporter() {
  if (!env.SMTP_HOST) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
    });
  }
  return transporter;
}

export async function sendEmail({ to, subject, text, html }) {
  const t = getTransporter();
  if (!t) {
    console.log('\n📧 [DEV EMAIL - SMTP not configured]');
    console.log(`To: ${to}\nSubject: ${subject}\n${text || html}\n`);
    return { dev: true };
  }
  return t.sendMail({ from: env.EMAIL_FROM, to, subject, text, html });
}
