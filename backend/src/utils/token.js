import jwt from 'jsonwebtoken';
import { env, isProd } from '../config/env.js';

/** Used by Module 1's login and by scripts/devToken.js */
export function signToken(user) {
  return jwt.sign({ id: user._id.toString(), role: user.role }, env.JWT_SECRET, { expiresIn: env.JWT_EXPIRES_IN });
}

export function verifyToken(token) {
  return jwt.verify(token, env.JWT_SECRET);
}

export const cookieOptions = {
  httpOnly: true, // JS in the browser can't read it -> safer than localStorage
  sameSite: 'lax',
  secure: isProd,
  maxAge: 24 * 60 * 60 * 1000,
};
