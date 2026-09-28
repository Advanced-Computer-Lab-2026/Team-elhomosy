import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { verifyToken } from '../utils/token.js';
import { env } from '../config/env.js';
import { ROLES } from '../constants/enums.js';

/**
 * protect: requires a valid login. Reads the JWT from the httpOnly cookie (browser)
 * or from "Authorization: Bearer <token>" (Postman). Loads the user fresh from the DB
 * on every request, so a deactivated account is locked out immediately (req 1, req 10).
 */
export const protect = asyncHandler(async (req, _res, next) => {
  const header = req.headers.authorization;
  const token = req.cookies?.[env.COOKIE_NAME] || (header?.startsWith('Bearer ') ? header.slice(7) : null);
  if (!token) throw new ApiError(401, 'Please log in');

  let payload;
  try {
    payload = verifyToken(token);
  } catch {
    throw new ApiError(401, 'Session expired, please log in again');
  }

  const user = await User.findById(payload.id);
  if (!user) throw new ApiError(401, 'Account no longer exists');
  if (!user.isActive) throw new ApiError(403, 'This account is deactivated');

  req.user = user;
  next();
});

/** authorize('coordinator', 'admin') - only these roles may continue. Use AFTER protect. */
export const authorize =
  (...roles) =>
  (req, _res, next) => {
    if (!roles.includes(req.user.role)) {
      return next(new ApiError(403, 'You are not allowed to do this'));
    }
    next();
  };

/** requireStudentType('advising') - for Advising-Student-only or Normal-Student-only routes. */
export const requireStudentType = (type) => (req, _res, next) => {
  if (req.user.role !== ROLES.STUDENT || req.user.student?.studentType !== type) {
    return next(new ApiError(403, `Only ${type} students can do this`));
  }
  next();
};

/**
 * requireActiveAdvisor - an advisor removed from the advising system (Module 5, req 12)
 * keeps their account but must lose access to advisor features. Use on advisor routes.
 * Non-advisors (e.g. coordinators) pass through untouched.
 */
export const requireActiveAdvisor = (req, _res, next) => {
  if (req.user.role === ROLES.ADVISOR && !req.user.advisor?.inAdvisingSystem) {
    return next(new ApiError(403, 'You are not currently part of the advising system'));
  }
  next();
};
