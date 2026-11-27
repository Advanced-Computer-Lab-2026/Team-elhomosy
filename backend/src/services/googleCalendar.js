import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { CalendarConnection, StudentSchedule, Term } from '../models/index.js';
import { studentEntries } from './extraHoursEntries.js';
import { ApiError } from '../utils/ApiError.js';
import { STUDENT_TYPES } from '../constants/enums.js';
import { buildCalendarEvents } from './scheduleEvents.js';

/**
 * Module 2 (req 116): Google Calendar over OAuth 2.0 (authorization-code flow, plain fetch, no SDK).
 * - The student signs in on Google's own page. We never ask for, see or store a password.
 * - We keep only the OAuth tokens, encrypted with AES-256-GCM (key derived from JWT_SECRET).
 * - Scope: calendar.events (create/delete events) + openid email (to show which account is linked).
 *
 * Other modules: call syncCalendarForStudent(studentId) after a schedule is processed again (e.g. Module 9,
 * req 81) to refresh a connected student's calendar. It does nothing when the student never connected one.
 */

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const CALENDAR_API = 'https://www.googleapis.com/calendar/v3';
const EVENTS_SCOPE = 'https://www.googleapis.com/auth/calendar.events';
const SCOPES = ['openid', 'email', EVENTS_SCOPE];
const STATE_PURPOSE = 'calendar-oauth';
const PARALLEL_REQUESTS = 5;

export const isCalendarConfigured = () => Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);

function requireConfigured() {
  if (!isCalendarConfigured()) {
    throw new ApiError(503, 'Calendar sync is not set up on this server yet. Ask the administrator to add the Google OAuth keys.');
  }
}

// ---------------------------------------------------------------- token encryption

const KEY = crypto.createHash('sha256').update(`${env.JWT_SECRET}:calendar-tokens`).digest();

export function encrypt(plain) {
  if (!plain) return undefined;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', KEY, iv);
  const data = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), data.toString('base64')].join(':');
}

export function decrypt(stored) {
  if (!stored) return null;
  try {
    const [, iv, tag, data] = stored.split(':');
    const decipher = crypto.createDecipheriv('aes-256-gcm', KEY, Buffer.from(iv, 'base64'));
    decipher.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8');
  } catch {
    return null; // JWT_SECRET changed: the student just connects again
  }
}

// ---------------------------------------------------------------- OAuth

/** The Google consent-page URL for this user. `state` is a short-lived signed token naming the user. */
export function buildAuthUrl(userId) {
  requireConfigured();
  const state = jwt.sign({ sub: String(userId), purpose: STATE_PURPOSE }, env.JWT_SECRET, { expiresIn: '10m' });
  const params = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: env.GOOGLE_REDIRECT_URI,
    response_type: 'code',
    scope: SCOPES.join(' '),
    access_type: 'offline', // we need a refresh token to sync later without asking again
    prompt: 'consent', // makes Google return the refresh token even if the student connected before
    include_granted_scopes: 'true',
    state,
  });
  return `${AUTH_URL}?${params}`;
}

/** Returns the user id inside a valid `state`, or throws. */
export function verifyState(state) {
  try {
    const payload = jwt.verify(String(state ?? ''), env.JWT_SECRET);
    if (payload.purpose !== STATE_PURPOSE) throw new Error('wrong purpose');
    return payload.sub;
  } catch {
    throw new ApiError(400, 'This calendar link has expired. Start again from the Calendar sync page.');
  }
}

async function tokenRequest(fields) {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, ...fields }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(body.error_description || body.error || `Google token request failed (${res.status})`);
    err.code = body.error;
    throw err;
  }
  return body;
}

/** Email inside the id_token Google returned over TLS together with the access token. */
function emailFromIdToken(idToken) {
  try {
    const payload = JSON.parse(Buffer.from(idToken.split('.')[1], 'base64url').toString('utf8'));
    return payload.email ?? null;
  } catch {
    return null;
  }
}

/** Exchanges the code from Google's redirect and saves (or replaces) the user's connection. */
export async function connectWithCode(userId, code) {
  requireConfigured();
  if (!code) throw new ApiError(400, 'Google did not send an authorization code');

  const tokens = await tokenRequest({ code, redirect_uri: env.GOOGLE_REDIRECT_URI, grant_type: 'authorization_code' });
  if (!String(tokens.scope ?? '').split(' ').includes(EVENTS_SCOPE)) {
    throw new ApiError(400, 'Allow GUC Scheduling to manage your calendar events, otherwise your schedule cannot be added.');
  }
  if (!tokens.refresh_token) throw new ApiError(400, 'Google did not grant offline access. Please try again.');

  const accountEmail = emailFromIdToken(tokens.id_token);
  const previous = await CalendarConnection.findOne({ user: userId });
  // Event ids from another Google account mean nothing in this one, so only keep them for the same account.
  const keepEvents = previous && previous.accountEmail === accountEmail ? previous.events : [];

  return CalendarConnection.findOneAndUpdate(
    { user: userId },
    {
      $set: {
        provider: 'google',
        accountEmail,
        calendarId: 'primary',
        scope: tokens.scope,
        accessToken: encrypt(tokens.access_token),
        refreshToken: encrypt(tokens.refresh_token),
        accessTokenExpiresAt: new Date(Date.now() + (tokens.expires_in ?? 3600) * 1000),
        connectedAt: new Date(),
        events: keepEvents,
        lastSyncError: null,
      },
    },
    { upsert: true, new: true }
  );
}

/** A valid access token for this connection, refreshing it when it is (nearly) expired. */
async function accessTokenFor(conn) {
  const cached = decrypt(conn.accessToken);
  if (cached && conn.accessTokenExpiresAt && conn.accessTokenExpiresAt.getTime() - Date.now() > 60_000) return cached;

  const refreshToken = decrypt(conn.refreshToken);
  if (!refreshToken) {
    await CalendarConnection.deleteOne({ _id: conn._id });
    throw new ApiError(409, 'Your calendar connection has expired. Connect your Google Calendar again.');
  }
  try {
    const tokens = await tokenRequest({ refresh_token: refreshToken, grant_type: 'refresh_token' });
    conn.accessToken = encrypt(tokens.access_token);
    conn.accessTokenExpiresAt = new Date(Date.now() + (tokens.expires_in ?? 3600) * 1000);
    await CalendarConnection.updateOne(
      { _id: conn._id },
      { $set: { accessToken: conn.accessToken, accessTokenExpiresAt: conn.accessTokenExpiresAt } }
    );
    return tokens.access_token;
  } catch (err) {
    if (err.code === 'invalid_grant') {
      // The student removed our access in their Google account settings
      await CalendarConnection.deleteOne({ _id: conn._id });
      throw new ApiError(409, 'Google Calendar access was removed from your Google account. Connect it again.');
    }
    throw new ApiError(502, `Could not reach Google Calendar: ${err.message}`);
  }
}

// ---------------------------------------------------------------- Calendar API

async function calendarRequest(token, method, path, body) {
  const res = await fetch(`${CALENDAR_API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body && { 'Content-Type': 'application/json' }) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error?.message || `Google Calendar answered ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

const eventsPath = (conn) => `/calendars/${encodeURIComponent(conn.calendarId || 'primary')}/events`;

async function deleteEvent(token, conn, eventId) {
  try {
    await calendarRequest(token, 'DELETE', `${eventsPath(conn)}/${encodeURIComponent(eventId)}`);
  } catch (err) {
    if (err.status !== 404 && err.status !== 410) throw err; // already deleted by the student: fine
  }
}

/** Runs `fn` over `items`, at most PARALLEL_REQUESTS at a time, and returns the results in order. */
async function mapLimited(items, fn) {
  const results = [];
  for (let i = 0; i < items.length; i += PARALLEL_REQUESTS) {
    results.push(...(await Promise.all(items.slice(i, i + PARALLEL_REQUESTS).map(fn))));
  }
  return results;
}

// ---------------------------------------------------------------- schedule

/** The student's PROCESSED schedule for the current term (standard for normal, advising for advising students), or null. */
export async function findProcessedSchedule(student) {
  const term = await Term.findOne({ isCurrent: true });
  if (!term) return null;
  const kind = student.student?.studentType === STUDENT_TYPES.ADVISING ? 'advising' : 'standard';
  const schedule = await StudentSchedule.findOne({ student: student._id, term: term._id, kind, status: 'processed' })
    .populate('term')
    .populate({ path: 'entries.offering', populate: { path: 'course' } });
  if (!schedule) return null;
  // Only the courses the student may see (services/extraHoursEntries.js): an extra-hours course whose hours were refunded
  // or cancelled after processing is not synced. A plain copy; it is never saved.
  const { entries } = await studentEntries(schedule);
  const keep = new Set(entries.map((e) => String(e.course?._id ?? e.course)));
  const copy = schedule.toObject();
  copy.entries = copy.entries.filter((e) => keep.has(String(e.course?._id ?? e.course)));
  return copy;
}

/**
 * Replaces the events we created before with the current processed schedule.
 * Returns { connection, created }. Throws ApiError(404) when not connected, ApiError(409) when not processed.
 */
export async function syncCalendar(student) {
  requireConfigured();
  const conn = await CalendarConnection.findOne({ user: student._id }).select('+accessToken +refreshToken +accessTokenExpiresAt');
  if (!conn) throw new ApiError(404, 'Connect your Google Calendar first.');

  const schedule = await findProcessedSchedule(student);
  if (!schedule) {
    throw new ApiError(409, 'Your schedule has not been processed yet. You can sync it once it is final.');
  }
  const bodies = buildCalendarEvents(schedule);
  const token = await accessTokenFor(conn);

  try {
    await mapLimited(conn.events, (e) => deleteEvent(token, conn, e.eventId));
  } catch (err) {
    await CalendarConnection.updateOne({ _id: conn._id }, { $set: { lastSyncError: err.message } });
    throw new ApiError(502, `Could not remove the old events from Google Calendar: ${err.message}`);
  }

  const created = [];
  let failure = null;
  await mapLimited(bodies, async (body) => {
    try {
      const event = await calendarRequest(token, 'POST', eventsPath(conn), body);
      created.push({ eventId: event.id, courseCode: body.extendedProperties.private.courseCode, slotType: body.extendedProperties.private.slotType });
    } catch (err) {
      failure ??= err;
    }
  });

  // Save what was created even on failure, so the next sync removes it instead of duplicating it.
  const update = { events: created, lastSyncError: failure ? failure.message : null };
  if (!failure) Object.assign(update, { lastSyncedAt: new Date(), lastSyncedSchedule: schedule._id, lastSyncedVersion: schedule.version });
  const connection = await CalendarConnection.findByIdAndUpdate(conn._id, { $set: update }, { new: true });

  if (failure) throw new ApiError(502, `Google Calendar stopped part-way (${created.length} of ${bodies.length} events added): ${failure.message}`);
  return { connection, created: created.length };
}

/** For other modules: re-sync if this student has a connected calendar; never throws. */
export async function syncCalendarForStudent(student) {
  if (!isCalendarConfigured() || !(await CalendarConnection.exists({ user: student._id }))) return null;
  try {
    return await syncCalendar(student);
  } catch (err) {
    console.error(`Calendar re-sync for ${student.email} failed:`, err.message);
    return null;
  }
}

/** Removes our events (unless keepEvents), revokes the Google token and forgets the connection. */
export async function disconnectCalendar(student, { keepEvents = false } = {}) {
  const conn = await CalendarConnection.findOne({ user: student._id }).select('+accessToken +refreshToken +accessTokenExpiresAt');
  if (!conn) return { removed: 0 };

  let removed = 0;
  if (isCalendarConfigured()) {
    try {
      const token = await accessTokenFor(conn);
      if (!keepEvents) {
        await mapLimited(conn.events, (e) => deleteEvent(token, conn, e.eventId));
        removed = conn.events.length;
      }
      await fetch(`${REVOKE_URL}?${new URLSearchParams({ token: decrypt(conn.refreshToken) ?? token })}`, { method: 'POST' });
    } catch (err) {
      console.error(`Calendar disconnect clean-up for ${student.email} failed:`, err.message); // still forget the tokens
    }
  }
  await CalendarConnection.deleteOne({ _id: conn._id });
  return { removed };
}
