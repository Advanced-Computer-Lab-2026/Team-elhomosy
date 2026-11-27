import { env, isProd } from '../config/env.js';
import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { signToken, cookieOptions } from '../utils/token.js';
import { EMAIL_DOMAINS, ROLES } from '../constants/enums.js';
import { escapeRegex } from '../utils/query.js';

const EMAIL_FORMAT = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Login errors are specific so the user knows exactly what to fix, in one short line. Every error tells the page:
 *   message  the line shown in the red box
 *   details  { field: 'email' | 'password' | null } (which input to outline in red)
 */
const loginError = (status, message, field) => new ApiError(status, message, { field });

// ---------------------------------------------------------------- POST /api/auth/login   (req 1)

export const login = asyncHandler(async (req, res) => {
  const email = String(req.body?.email ?? '').trim().toLowerCase();
  const password = String(req.body?.password ?? '');

  // Same checks as the login page, so the API gives the same clear answers when called directly.
  if (!email) throw loginError(400, 'Enter your GUC email', 'email');
  if (!EMAIL_FORMAT.test(email)) throw loginError(400, 'Incorrect email format', 'email');
  if (!email.endsWith(EMAIL_DOMAINS.STAFF) && !email.endsWith(EMAIL_DOMAINS.STUDENT)) {
    throw loginError(400, 'Use your GUC email', 'email');
  }
  if (!password) throw loginError(400, 'Enter your password', 'password');

  const user = await User.findOne({ email }).select('+password');
  if (!user) throw loginError(401, 'No account with this email', 'email');

  const isMatch = await user.comparePassword(password);
  if (!isMatch) throw loginError(401, 'Incorrect password', 'password');

  // Checked AFTER the password, so an account's status is only revealed to someone who knows its password.
  if (!user.isActive) throw loginError(403, 'This account is deactivated', null);

  const token = signToken(user);
  res.cookie(env.COOKIE_NAME, token, { ...cookieOptions, secure: isProd });

  res.status(200).json({
    message: 'Login successful',
    user: user.toJSON(),
  });
});

// ---------------------------------------------------------------- POST /api/auth/logout   (req 3)

export const logout = asyncHandler(async (_req, res) => {
  res.clearCookie(env.COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,
  });

  res.status(200).json({ message: 'Logged out successfully' });
});

// ---------------------------------------------------------------- GET /api/auth/card-preview?local=   (login page ID card)

const LOCAL_PART = /^[a-z0-9._-]{1,64}$/;

/**
 * Feeds the animated ID card on the login page while the user types their email.
 *   GET /api/auth/card-preview?local=youssef.ibrahim      (the part of the email before "@")
 * Public (no login yet), so it deliberately returns ONLY the card type and the major (students) or role (staff):
 * never the name, student ID, email or anything else.
 *   { found: false }
 *   { found: true, kind: 'student', major: 'CS' }
 *   { found: true, kind: 'staff', role: 'advisor' }
 */
export const cardPreview = asyncHandler(async (req, res) => {
  const local = String(req.query.local ?? '').trim().toLowerCase();
  if (!LOCAL_PART.test(local)) return res.json({ found: false });

  const user = await User.findOne({ email: new RegExp(`^${escapeRegex(local)}@`) }, 'role student.major').lean();
  if (!user) return res.json({ found: false });

  if (user.role === ROLES.STUDENT) return res.json({ found: true, kind: 'student', major: user.student?.major ?? null });
  return res.json({ found: true, kind: 'staff', role: user.role });
});

// ---------------------------------------------------------------- GET /api/auth/me

export const getCurrentUser = asyncHandler(async (req, res) => {
  if (!req.user) {
    throw new ApiError(401, 'Please log in');
  }

  res.status(200).json({ user: req.user.toJSON() });
});