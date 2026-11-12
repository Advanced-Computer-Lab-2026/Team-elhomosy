import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

/**
 * Shared email helper (owned by Module 2, used by Module 5 for req 13 and others later).
 * If SMTP isn't configured in .env, the email is printed to the terminal instead,
 * so everyone can develop without real credentials.
 *
 *   await sendEmail({ to: 'x@guc.edu.eg', subject: 'Hi', html: '<p>Hello</p>' });
 *   await sendEmail({ to: advisor.email, ...advisorMembershipEmail(advisor, true) });   // with a template below
 */
let transporter = null;

function getTransporter() {
  if (!env.SMTP_HOST) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      // Only log in when a user is set: relay servers without login reject empty credentials
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    });
  }
  return transporter;
}

export async function sendEmail({ to, subject, text, html }) {
  // Demo mode (EMAIL_REDIRECT_TO in .env): deliver to one real inbox and say who it was really for.
  if (env.EMAIL_REDIRECT_TO && env.EMAIL_REDIRECT_TO !== to) {
    subject = `[to: ${to}] ${subject}`;
    text = text && `(Redirected for the demo. Real recipient: ${to})\n\n${text}`;
    html = html && `<p style="color:#64748b;font-size:12px">Redirected for the demo. Real recipient: ${to}</p>${html}`;
    to = env.EMAIL_REDIRECT_TO;
  }

  const t = getTransporter();
  if (!t) {
    console.log('\n📧 [DEV EMAIL - SMTP not configured]');
    console.log(`To: ${to}\nSubject: ${subject}\n${text || html}\n`);
    return { dev: true };
  }
  return t.sendMail({ from: env.EMAIL_FROM, to, subject, text, html });
}

// ---------------------------------------------------------------- templates
// Each template returns { subject, text, html }, ready to spread into sendEmail({ to, ...template }).
// `text` is what the terminal shows in development and what plain-text mail clients show.

const escapeHtml = (s = '') =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Wraps paragraphs in a simple branded layout. Inline styles only: email clients ignore <style> tags. */
function layout(paragraphs, extraHtml = '') {
  const body = paragraphs.map((p) => `<p style="margin:0 0 14px">${escapeHtml(p)}</p>`).join('');
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#0f172a;max-width:520px">
  <div style="font-weight:700;font-size:16px;color:#0F766E;margin-bottom:16px">GUC Scheduling</div>
  ${body}${extraHtml}
  <p style="margin:24px 0 0;color:#64748b;font-size:12px">This is an automated message from the GUC Scheduling system. Please do not reply.</p>
</div>`;
}

/** Req 2: the one-time password for resetting a password. */
export function otpEmail(user, otp, minutes = env.OTP_EXPIRES_MINUTES) {
  const lines = [
    `Dear ${user.fullName},`,
    'We received a request to reset your GUC Scheduling password. Use this one-time password to continue:',
  ];
  const after = [
    `It expires in ${minutes} minutes and can only be used once.`,
    'If you did not ask to reset your password, you can ignore this email. Your password will not change.',
  ];
  return {
    subject: 'Your GUC Scheduling password reset code',
    text: [...lines, `    ${otp}`, ...after].join('\n\n'),
    html: layout(
      lines,
      `<div style="font-size:28px;font-weight:700;letter-spacing:8px;margin:4px 0 18px">${escapeHtml(otp)}</div>` +
        after.map((p) => `<p style="margin:0 0 14px">${escapeHtml(p)}</p>`).join('')
    ),
  };
}

/** Req 2: confirmation after the password was changed. */
export function passwordChangedEmail(user) {
  const lines = [
    `Dear ${user.fullName},`,
    'Your GUC Scheduling password was just changed. You can now log in with your new password.',
    'If you did not make this change, contact the system administrator immediately.',
  ];
  return { subject: 'Your GUC Scheduling password was changed', text: lines.join('\n\n'), html: layout(lines) };
}

/** Req 13: an advisor was added to (added = true) or removed from (added = false) the advising system. */
export function advisorMembershipEmail(advisor, added) {
  const lines = added
    ? [
        `Dear ${advisor.fullName},`,
        'You have been added to the GUC advising system. You can now view advising students and their advising details.',
        `Log in at ${env.CLIENT_URL} to get started.`,
      ]
    : [
        `Dear ${advisor.fullName},`,
        'You have been removed from the GUC advising system. You can no longer view or manage advising students.',
        'Your previous actions remain in the schedule activity history.',
      ];
  return {
    subject: added ? 'You were added to the GUC advising system' : 'You were removed from the GUC advising system',
    text: lines.join('\n\n'),
    html: layout(lines),
  };
}

/**
 * Req 118: warning to an advising student after their second (or later) consecutive probation semester.
 * `semesters` = consecutive probation semesters so far, `gpa` = current GPA (GUC scale, 3.70 or above = probation).
 */
export function probationWarningEmail(student, { semesters, gpa } = {}) {
  const count = semesters >= 2 ? semesters : 2;
  const warning =
    'This is an official warning: if you do not leave probation in the following semester, you may be exposed to termination from the university.';
  const intro = [
    `Dear ${student.fullName},`,
    `Our records show that you have remained on academic probation for ${count} consecutive semesters` +
      (typeof gpa === 'number' ? ` (current GPA ${gpa.toFixed(2)}; probation is a GPA of 3.70 or above).` : '.'),
  ];
  const after = [
    'Please meet your academic advisor as soon as possible to plan your courses and the support you need to raise your GPA.',
    `You can review your academic history and advising details at ${env.CLIENT_URL}.`,
  ];
  return {
    subject: 'Academic probation warning: risk of termination',
    text: [...intro, warning, ...after].join('\n\n'),
    html: layout(
      intro,
      `<div style="border-left:4px solid #DC2626;background:#FEF2F2;padding:12px 14px;margin:0 0 14px;font-weight:700">${escapeHtml(warning)}</div>` +
        after.map((p) => `<p style="margin:0 0 14px">${escapeHtml(p)}</p>`).join('')
    ),
  };
}
