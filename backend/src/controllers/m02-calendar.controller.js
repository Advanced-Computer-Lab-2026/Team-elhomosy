import { CalendarConnection, User } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { env } from '../config/env.js';
import { CALENDAR_PROVIDERS, UNIVERSITY_TIMEZONE } from '../constants/enums.js';
import { scheduleSessions } from '../services/scheduleEvents.js';
import {
  isCalendarConfigured,
  buildAuthUrl,
  verifyState,
  connectWithCode,
  findProcessedSchedule,
  syncCalendar,
  disconnectCalendar,
} from '../services/googleCalendar.js';

/**
 * MODULE 2, req 116: connect a third-party calendar (Google Calendar) with OAuth and sync the processed schedule.
 * Normal and Advising Students only, each acting on their own account. Only the Module 2 owner edits this file.
 */

const PAGE = '/calendar-sync'; // frontend page Google's redirect returns to

const connectionView = (conn) =>
  conn && {
    provider: conn.provider,
    accountEmail: conn.accountEmail,
    connectedAt: conn.connectedAt,
    lastSyncedAt: conn.lastSyncedAt,
    lastSyncedVersion: conn.lastSyncedVersion,
    lastSyncError: conn.lastSyncError,
    eventCount: conn.events?.length ?? 0,
  };

function scheduleView(schedule, conn) {
  if (!schedule) return { processed: false };
  const term = schedule.term;
  const sessions = scheduleSessions(schedule);
  return {
    processed: true,
    id: schedule._id,
    version: schedule.version,
    processedAt: schedule.processedAt,
    term: term && { name: term.name, teachingStart: term.teachingStart, teachingEnd: term.teachingEnd },
    courseCount: schedule.entries.length,
    sessions,
    // Re-processed (e.g. reopened then processed again) after the last sync, or a different schedule
    changedSinceSync: Boolean(
      conn?.lastSyncedAt &&
        (String(conn.lastSyncedSchedule) !== String(schedule._id) ||
          conn.lastSyncedVersion !== schedule.version ||
          (schedule.processedAt && schedule.processedAt > conn.lastSyncedAt))
    ),
  };
}

// ---------------------------------------------------------------- GET /api/notifications/calendar

/**
 * Everything the Calendar sync page needs.
 * 200 { configured, provider, timeZone, connection: {...} | null, schedule: { processed, term, sessions, changedSinceSync, ... } }
 */
export const getCalendarStatus = asyncHandler(async (req, res) => {
  const [conn, schedule] = await Promise.all([
    CalendarConnection.findOne({ user: req.user._id }),
    findProcessedSchedule(req.user),
  ]);
  res.json({
    configured: isCalendarConfigured(),
    provider: CALENDAR_PROVIDERS.GOOGLE,
    timeZone: UNIVERSITY_TIMEZONE,
    connection: connectionView(conn),
    schedule: scheduleView(schedule, conn),
  });
});

// ---------------------------------------------------------------- GET /api/notifications/calendar/google/connect

/** 200 { url }: the page sends the browser to Google's consent screen. 503 when the OAuth app isn't configured. */
export const startGoogleConnect = asyncHandler(async (req, res) => {
  res.json({ url: buildAuthUrl(req.user._id) });
});

// ---------------------------------------------------------------- GET /api/notifications/calendar/google/callback

/**
 * Google redirects the browser here after the consent screen (public route: the signed `state` names the user).
 * Saves the connection, syncs right away when the schedule is processed, then redirects back to the page with
 * ?calendar=connected|synced|denied|error (&message=) so it can show the result.
 */
export const googleCallback = async (req, res) => {
  const back = (params) => res.redirect(`${env.CLIENT_URL}${PAGE}?${new URLSearchParams(params)}`);
  try {
    if (req.query.error) return back({ calendar: 'denied' }); // the student pressed Cancel on Google's page

    const userId = verifyState(req.query.state);
    const user = await User.findById(userId);
    if (!user || !user.isActive || user.role !== 'student') throw new ApiError(403, 'Only active students can connect a calendar');

    await connectWithCode(user._id, req.query.code);

    if (!(await findProcessedSchedule(user))) return back({ calendar: 'connected' });
    try {
      const { created } = await syncCalendar(user);
      return back({ calendar: 'synced', events: String(created) });
    } catch (err) {
      return back({ calendar: 'connected', message: err.message });
    }
  } catch (err) {
    console.error('Google Calendar callback failed:', err.message);
    return back({ calendar: 'error', message: err.statusCode ? err.message : 'Google Calendar could not be connected. Please try again.' });
  }
};

// ---------------------------------------------------------------- POST /api/notifications/calendar/sync

/** Replaces the synced events with the current processed schedule.  200 { connection, created } · 404 not connected · 409 not processed */
export const syncMyCalendar = asyncHandler(async (req, res) => {
  const { connection, created } = await syncCalendar(req.user);
  res.json({ connection: connectionView(connection), created });
});

// ---------------------------------------------------------------- DELETE /api/notifications/calendar?keepEvents=true

/** Disconnects: removes our events (unless keepEvents=true), revokes Google access, deletes the stored tokens.  200 { removed } */
export const disconnectMyCalendar = asyncHandler(async (req, res) => {
  const { removed } = await disconnectCalendar(req.user, { keepEvents: req.query.keepEvents === 'true' });
  res.json({ removed });
});
