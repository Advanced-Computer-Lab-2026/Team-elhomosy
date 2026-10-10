import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { User, Notification, Term } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { paging } from '../utils/query.js';
import { sendEmail, otpEmail, passwordChangedEmail } from '../utils/email.js';
import { createNotification } from '../utils/notify.js';
import { env } from '../config/env.js';
import { EMAIL_DOMAINS } from '../constants/enums.js';
import { buildNotifications } from '../seed/modules/m02-notifications.js';

/**
 * MODULE 2: Email, OTP & Notifications.
 * Req 2: reset a password with a one-time password (OTP) emailed to the GUC address.
 * Req 5: view my in-app notifications and mark them as read.
 * Req 13 (advisor added/removed email) is sent by Module 5 using the templates in utils/email.js.
 * Only the Module 2 owner edits this file.
 */

const OTP_MAX_ATTEMPTS = 5;
const OTP_RESEND_SECONDS = 60;
const PASSWORD_RULE = /^(?=.*[A-Za-z])(?=.*\d).{8,}$/;

// Same answer whether or not the account exists, so the form can't be used to discover who has an account.
const FORGOT_MESSAGE = 'If an active account uses this GUC email, a one-time password was sent to it.';

// ---------------------------------------------------------------- small helpers

function normalizeGucEmail(raw) {
  const email = String(raw ?? '').trim().toLowerCase();
  if (!email) throw new ApiError(400, 'Enter your GUC email');
  if (!email.endsWith(EMAIL_DOMAINS.STAFF) && !email.endsWith(EMAIL_DOMAINS.STUDENT)) {
    throw new ApiError(400, `Use your GUC email (${EMAIL_DOMAINS.STAFF} or ${EMAIL_DOMAINS.STUDENT})`);
  }
  return email;
}

const clearReset = (userId) => User.updateOne({ _id: userId }, { $unset: { passwordReset: 1 } });

/**
 * Finds the account behind (email, otp) or throws. Every wrong guess counts; after OTP_MAX_ATTEMPTS
 * the code is thrown away, so a 6-digit code can't be brute-forced.
 */
async function checkOtp(rawEmail, rawOtp) {
  const email = normalizeGucEmail(rawEmail);
  const otp = String(rawOtp ?? '').trim();
  if (!/^\d{6}$/.test(otp)) throw new ApiError(400, 'Enter the 6-digit code from the email');

  const user = await User.findOne({ email }).select('+password +passwordReset');
  const reset = user?.passwordReset;
  if (!user || !user.isActive || !reset?.otpHash) {
    throw new ApiError(400, 'This code is not valid. Request a new one.');
  }
  if (reset.expiresAt < new Date()) {
    await clearReset(user._id);
    throw new ApiError(400, 'This code has expired. Request a new one.');
  }

  if (!(await bcrypt.compare(otp, reset.otpHash))) {
    const attempts = (reset.attempts ?? 0) + 1;
    const left = OTP_MAX_ATTEMPTS - attempts;
    if (left <= 0) {
      await clearReset(user._id);
      throw new ApiError(429, 'Too many wrong attempts. Request a new code.');
    }
    await User.updateOne({ _id: user._id }, { $inc: { 'passwordReset.attempts': 1 } });
    throw new ApiError(400, `Wrong code. ${left} ${left === 1 ? 'attempt' : 'attempts'} left.`);
  }
  return user;
}

// ---------------------------------------------------------------- POST /api/notifications/password/forgot   (req 2)

/**
 *   POST /api/notifications/password/forgot   { email }
 * Emails a 6-digit OTP valid for OTP_EXPIRES_MINUTES. Only a bcrypt hash of it is stored.
 * A new code replaces the old one, but not more often than every OTP_RESEND_SECONDS.
 * 200 { message, expiresInMinutes, resendInSeconds } · 400 not a GUC email · 502 the email could not be sent
 */
export const forgotPassword = asyncHandler(async (req, res) => {
  const email = normalizeGucEmail(req.body?.email);
  const minutes = env.OTP_EXPIRES_MINUTES;
  const reply = { message: FORGOT_MESSAGE, expiresInMinutes: minutes, resendInSeconds: OTP_RESEND_SECONDS };

  const user = await User.findOne({ email }).select('+passwordReset');
  if (!user || !user.isActive) return res.json(reply); // deactivated accounts can't log in, so they can't reset either

  // The last code was sent at expiresAt - lifetime. Too soon: keep the code already on its way.
  const sentAt = user.passwordReset?.expiresAt?.getTime() - minutes * 60_000;
  if (sentAt && Date.now() - sentAt < OTP_RESEND_SECONDS * 1000) return res.json(reply);

  const otp = crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
  await User.updateOne(
    { _id: user._id },
    {
      $set: {
        passwordReset: {
          otpHash: await bcrypt.hash(otp, 10),
          expiresAt: new Date(Date.now() + minutes * 60_000),
          attempts: 0,
        },
      },
    }
  );

  try {
    await sendEmail({ to: user.email, ...otpEmail(user, otp, minutes) });
  } catch (err) {
    console.error(`OTP email to ${user.email} failed:`, err.message);
    await clearReset(user._id);
    throw new ApiError(502, 'We could not send the email right now. Please try again in a moment.');
  }

  res.json(reply);
});

// ---------------------------------------------------------------- POST /api/notifications/password/verify   (req 2)

/**
 *   POST /api/notifications/password/verify   { email, otp }
 * Lets the page check the code before asking for the new password. The code stays valid for /reset.
 * 200 { valid: true } · 400 wrong / expired code · 429 too many attempts
 */
export const verifyOtp = asyncHandler(async (req, res) => {
  await checkOtp(req.body?.email, req.body?.otp);
  res.json({ valid: true });
});

// ---------------------------------------------------------------- POST /api/notifications/password/reset   (req 2)

/**
 *   POST /api/notifications/password/reset   { email, otp, newPassword }
 * Checks the code again, sets the new password (hashed by the User model), deletes the code,
 * then sends a confirmation email and an in-app notification.
 * 200 { message } · 400 wrong code / weak password / same password · 429 too many attempts
 */
export const resetPassword = asyncHandler(async (req, res) => {
  const newPassword = String(req.body?.newPassword ?? '');
  if (!PASSWORD_RULE.test(newPassword)) {
    throw new ApiError(400, 'The new password needs at least 8 characters, including a letter and a number');
  }

  const user = await checkOtp(req.body?.email, req.body?.otp);
  if (await user.comparePassword(newPassword)) {
    throw new ApiError(400, 'Choose a password different from your current one');
  }

  user.password = newPassword;
  user.passwordReset = undefined;
  await user.save();

  try {
    await sendEmail({ to: user.email, ...passwordChangedEmail(user) });
  } catch (err) {
    console.error(`Password-changed email to ${user.email} failed:`, err.message);
  }
  await createNotification({
    userId: user._id,
    title: 'Password changed',
    message: 'Your password was reset using a one-time password sent to your GUC email.',
    details:
      `Your GUC Scheduling password was changed on ${new Date().toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short' })} ` +
      `using a one-time password sent to ${user.email}.\n\n` +
      'You can now log in with your new password. A confirmation email was also sent to you.\n\n' +
      'If you did not make this change, contact the system administrator immediately so your account can be secured.',
    sender: 'GUC Scheduling (automatic)',
    type: 'password_changed',
    link: '/profile',
  });

  res.json({ message: 'Password updated. You can now log in with your new password.' });
});

// ---------------------------------------------------------------- starter notifications   (req 5)

/**
 * An account with NO notifications at all gets its starter set the first time it loads them: the same role-based
 * content `npm run seed` and `npm run seed:notifications` create. So the page is never empty on a database that
 * was filled before the notification seed existed, and nobody has to run a script by hand before a demo.
 * Accounts that already have any notification (seeded or real) are never touched.
 */
const starterInProgress = new Map(); // userId -> promise, so the bell and the page loading together add them once

function ensureStarterNotifications(user) {
  const key = String(user._id);
  if (!starterInProgress.has(key)) {
    const work = (async () => {
      if (await Notification.exists({ user: user._id })) return;
      const [everyone, currentTerm] = await Promise.all([User.find({}), Term.findOne({ isCurrent: true })]);
      const rows = (await buildNotifications(currentTerm, everyone)).filter((r) => String(r.user) === key);
      if (rows.length) await Notification.insertMany(rows);
    })()
      .catch((err) => console.error(`Starter notifications for ${user.email} failed:`, err.message))
      .finally(() => starterInProgress.delete(key));
    starterInProgress.set(key, work);
  }
  return starterInProgress.get(key);
}

// ---------------------------------------------------------------- GET /api/notifications   (req 5)

/**
 *   GET /api/notifications?status=unread|read&page=1&limit=20
 * Only the logged-in user's notifications, newest first.
 * 200 { items, total, page, limit, unreadCount }
 */
export const listMyNotifications = asyncHandler(async (req, res) => {
  await ensureStarterNotifications(req.user);
  const { page, limit, skip } = paging(req.query);
  const mine = { user: req.user._id };
  const filter = { ...mine };
  if (req.query.status === 'unread') filter.isRead = false;
  if (req.query.status === 'read') filter.isRead = true;

  const [items, total, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Notification.countDocuments(filter),
    Notification.countDocuments({ ...mine, isRead: false }),
  ]);
  res.json({ items, total, page, limit, unreadCount });
});

// ---------------------------------------------------------------- GET /api/notifications/unread-count   (req 5)

/** For bells and sidebar badges.   200 { unreadCount } */
export const unreadCount = asyncHandler(async (req, res) => {
  await ensureStarterNotifications(req.user);
  const count = await Notification.countDocuments({ user: req.user._id, isRead: false });
  res.json({ unreadCount: count });
});

// ---------------------------------------------------------------- PATCH /api/notifications/:id/read   (req 5)

/**
 *   PATCH /api/notifications/:id/read
 * Users can only mark their OWN notifications: someone else's id answers 404, same as a missing one.
 * 200 { notification }
 */
export const markAsRead = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(400, 'Invalid notification id');

  const notification = await Notification.findOne({ _id: req.params.id, user: req.user._id });
  if (!notification) throw new ApiError(404, 'Notification not found');
  if (!notification.isRead) {
    notification.isRead = true;
    notification.readAt = new Date();
    await notification.save();
  }
  res.json({ notification });
});

// ---------------------------------------------------------------- PATCH /api/notifications/read-all   (req 5)

/** 200 { updated }: how many unread notifications were marked as read. */
export const markAllAsRead = asyncHandler(async (req, res) => {
  const { modifiedCount } = await Notification.updateMany(
    { user: req.user._id, isRead: false },
    { $set: { isRead: true, readAt: new Date() } }
  );
  res.json({ updated: modifiedCount });
});
