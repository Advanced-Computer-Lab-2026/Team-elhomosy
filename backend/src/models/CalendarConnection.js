import mongoose from 'mongoose';
import { CALENDAR_PROVIDERS } from '../constants/enums.js';

const { Schema } = mongoose;

/**
 * Module 2 (req 116): a student's link to a third-party calendar, made with OAuth.
 * We only keep the OAuth tokens Google gives us (encrypted, see services/googleCalendar.js),
 * never a calendar password. One connection per user.
 * `events` are the Google event ids we created, so a re-sync or disconnect can remove exactly those.
 */
const syncedEventSchema = new Schema(
  {
    eventId: { type: String, required: true },
    courseCode: String,
    slotType: String,
  },
  { _id: false }
);

const calendarConnectionSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    provider: { type: String, enum: Object.values(CALENDAR_PROVIDERS), default: CALENDAR_PROVIDERS.GOOGLE },
    accountEmail: { type: String, trim: true, lowercase: true }, // the Google account the student signed in with
    calendarId: { type: String, default: 'primary' },
    scope: { type: String },
    accessToken: { type: String, select: false }, // encrypted
    refreshToken: { type: String, select: false }, // encrypted
    accessTokenExpiresAt: { type: Date, select: false },
    connectedAt: { type: Date, default: Date.now },

    events: { type: [syncedEventSchema], default: [] },
    lastSyncedAt: { type: Date, default: null },
    lastSyncedSchedule: { type: Schema.Types.ObjectId, ref: 'StudentSchedule', default: null },
    lastSyncedVersion: { type: Number, default: null },
    lastSyncError: { type: String, default: null },
  },
  { timestamps: true }
);

export const CalendarConnection = mongoose.model('CalendarConnection', calendarConnectionSchema);
