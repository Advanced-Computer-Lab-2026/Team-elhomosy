import mongoose from 'mongoose';
import { OfficeHourSlot, Appointment, SLOT_TAKING_STATUSES } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { findCurrentTerm, isDeadlinePassed } from '../services/termDeadlines.js';
import {
  officeHoursWindow,
  buildOfficeHourTimes,
  overlaps,
  cairoDay,
  cairoTime,
  cairoInstant,
  addDays,
  weekStartOf,
  utcDay,
} from '../services/appointmentRules.js';

/**
 * MODULE 11: Advising appointments (slice 1: the advisor's office hours).
 * The rules (20 minutes, term window, cancel cut-off) are in services/appointmentRules.js.
 */

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const SLOT_STATES = Object.freeze({ FREE: 'free', BOOKED: 'booked', PAST: 'past' });

/** The slot ids (as strings) among `slotIds` that a meeting still holds -> the student who has it. */
async function takenSlots(slotIds) {
  if (slotIds.length === 0) return new Map();
  const meetings = await Appointment.find({ slot: { $in: slotIds }, status: { $in: SLOT_TAKING_STATUSES } })
    .select('slot student topic status')
    .populate('student', 'fullName')
    .lean();
  return new Map(meetings.map((m) => [String(m.slot), m]));
}

/** The place the advisor typed last time (the pop-up's default). */
async function lastPlaceOf(advisorId) {
  const last = await OfficeHourSlot.findOne({ advisor: advisorId, place: { $ne: '' } }).sort({ createdAt: -1 }).select('place').lean();
  return last?.place ?? '';
}

// ---------------------------------------------------------------- POST /appointments/office-hours

/**
 * Makes 20-minute office-hour times on the chosen weekdays, from startDate until the chosen end.
 * Times that overlap the advisor's existing ones are skipped. dryRun: true saves nothing and gives the same answer.
 * Returns { created, skipped, dates: ["YYYY-MM-DD", ...], startDate, endDate, dryRun }.
 */
export const addOfficeHours = asyncHandler(async (req, res) => {
  const now = new Date();
  const dryRun = req.body?.dryRun === true || req.body?.dryRun === 'true';
  const window = await officeHoursWindow(now);
  const { times, startDay, endDay } = buildOfficeHourTimes(req.body ?? {}, window, now);

  const place = String(req.body?.place ?? '').trim();
  if (!dryRun && !place) throw new ApiError(400, 'Enter a place or a meeting link');
  if (place.length > 200) throw new ApiError(400, 'The place can be at most 200 characters');

  // the advisor's existing times in the same period (any term: an advisor can't be in two places)
  const existing = times.length
    ? await OfficeHourSlot.find({ advisor: req.user._id, start: { $lt: times.at(-1).end }, end: { $gt: times[0].start } }).select('start end').lean()
    : [];
  const fresh = times.filter((t) => !existing.some((e) => overlaps(t, e)));
  const skipped = times.length - fresh.length;

  let created = fresh.length;
  let createdTimes = fresh;
  if (!dryRun && fresh.length) {
    const docs = fresh.map((t) => ({ advisor: req.user._id, term: window.term._id, start: t.start, end: t.end, place }));
    try {
      const saved = await OfficeHourSlot.insertMany(docs, { ordered: false });
      created = saved.length;
      createdTimes = saved;
    } catch (err) {
      // two pop-ups saving at once: keep what was inserted, count the duplicates as skipped
      if (err?.code !== 11000 && !err?.writeErrors) throw err;
      const inserted = err.insertedDocs ?? [];
      created = inserted.length;
      createdTimes = inserted;
    }
  }

  const dates = [...new Set(createdTimes.map((t) => cairoDay(t.start)))].sort();
  res.status(dryRun ? 200 : 201).json({
    created,
    skipped: skipped + (fresh.length - created),
    dates,
    startDate: startDay,
    endDate: endDay,
    dryRun,
  });
});

// ---------------------------------------------------------------- GET /appointments/office-hours?weekStart=

/**
 * One GUC week (Saturday to Thursday) of the advisor's office hours.
 * Each item: { _id, start, end, date, from, to, place, status: free|booked|past, student?: { _id, fullName } }.
 * Also: counts { total, booked, free, past }, the week, the current term (for the pop-up) and lastPlace.
 */
export const listOfficeHours = asyncHandler(async (req, res) => {
  const now = new Date();
  const asked = req.query.weekStart;
  if (asked && !ISO_DAY.test(asked)) throw new ApiError(400, 'weekStart must be a date (YYYY-MM-DD)');
  const weekStart = weekStartOf(asked || cairoDay(now));
  const weekEnd = addDays(weekStart, 5); // Thursday

  const slots = await OfficeHourSlot.find({
    advisor: req.user._id,
    start: { $gte: cairoInstant(weekStart), $lt: cairoInstant(addDays(weekStart, 7)) },
  })
    .sort({ start: 1 })
    .lean();
  const taken = await takenSlots(slots.map((s) => s._id));

  const counts = { total: slots.length, booked: 0, free: 0, past: 0 };
  const items = slots.map((s) => {
    const meeting = taken.get(String(s._id));
    const student = meeting?.student;
    let status = SLOT_STATES.FREE;
    if (meeting) status = SLOT_STATES.BOOKED;
    else if (s.start <= now) status = SLOT_STATES.PAST;
    counts[status] += 1;
    return {
      _id: s._id,
      start: s.start,
      end: s.end,
      date: cairoDay(s.start),
      from: cairoTime(s.start),
      to: cairoTime(s.end),
      place: s.place,
      status,
      ...(student && { student: { _id: student._id, fullName: student.fullName } }),
      // the week calendar opens the meeting from its block (a past one too, to read its note)
      ...(meeting && { meeting: { _id: meeting._id, topic: meeting.topic, status: meeting.status } }),
    };
  });
  // the calendar's "3 meetings · 9 free times": meetings still to come (or running), free times still bookable
  counts.meetings = items.filter((i) => i.meeting && i.meeting.status === 'booked' && new Date(i.end) > now).length;
  counts.freeTimes = items.filter((i) => i.status === SLOT_STATES.FREE).length;

  const term = await findCurrentTerm();
  res.json({
    weekStart,
    weekEnd,
    items,
    total: items.length,
    counts,
    term: term
      ? {
          _id: term._id,
          name: term.name,
          advisingDeadline: utcDay(term.advisingDeadline),
          advisingOpen: !isDeadlinePassed(term, 'advising', now),
        }
      : null,
    today: cairoDay(now),
    lastPlace: await lastPlaceOf(req.user._id),
  });
});

// ---------------------------------------------------------------- DELETE /appointments/office-hours/:id

/** Removes one of the advisor's own times, only while it is free and still in the future. */
export const removeOfficeHour = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(400, 'Invalid office-hour id');
  const slot = await OfficeHourSlot.findById(req.params.id);
  if (!slot) throw new ApiError(404, 'This time no longer exists');
  if (String(slot.advisor) !== String(req.user._id)) throw new ApiError(403, 'You can only remove your own office hours');
  if (slot.start <= new Date()) throw new ApiError(409, 'This time has already passed, so it stays in your history');
  const meeting = await Appointment.exists({ slot: slot._id, status: { $in: SLOT_TAKING_STATUSES } });
  if (meeting) throw new ApiError(409, 'A student booked this time. Cancel the meeting first.');

  await slot.deleteOne();
  res.json({ removed: slot._id });
});
