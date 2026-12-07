import mongoose from 'mongoose';
import { OfficeHourSlot, Appointment, SLOT_TAKING_STATUSES, APPOINTMENT_STATUSES, APPOINTMENT_TOPICS, CANCELLED_BY, CalendarConnection, User } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { findCurrentTerm, isDeadlinePassed } from '../services/termDeadlines.js';
import {
  MEETING_MINUTES,
  addDays,
  alreadyBookedText,
  assertCanBook,
  assertCanCancel,
  cairoDay,
  cairoInstant,
  cairoTime,
  cancelUntil,
  dayText,
  slotText,
  studentAdvisor,
  utcDay,
} from '../services/appointmentRules.js';
import { notifyMeetingBooked, notifyMeetingCancelledByStudent, TOPIC_LABELS } from '../services/appointmentEvents.js';
import { ROLES } from '../constants/enums.js';

/**
 * MODULE 11, slice 2: the advising student's meetings with their own advisor.
 * Rules: services/appointmentRules.js. Notifications: services/appointmentEvents.js.
 * A student NEVER receives advisorNote or tickedPoints (studentView picks the fields one by one).
 */

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const TOPIC_VALUES = Object.values(APPOINTMENT_TOPICS);

/** What a student may see of a meeting (slot populated). */
function studentView(a) {
  const slot = a.slot ?? {};
  return {
    _id: a._id,
    status: a.status,
    topic: a.topic,
    studentNote: a.studentNote,
    cancelledBy: a.cancelledBy ?? null,
    cancelledAt: a.cancelledAt ?? null,
    createdAt: a.createdAt,
    start: slot.start,
    end: slot.end,
    date: slot.start ? cairoDay(slot.start) : null,
    from: slot.start ? cairoTime(slot.start) : null,
    to: slot.end ? cairoTime(slot.end) : null,
    place: slot.place ?? '',
    cancelUntil: slot.start ? cancelUntil(slot.start) : null,
  };
}

/** The advisor's latest place (a room or a link) from their newest office-hour time. */
async function placeOf(advisorId) {
  const last = await OfficeHourSlot.findOne({ advisor: advisorId, place: { $ne: '' } }).sort({ createdAt: -1 }).select('place').lean();
  return last?.place ?? '';
}

/** The advisor's bookable slots (term, future, before the deadline) between two instants, with which ones are taken. */
async function advisorSlots(advisorId, term, from, to, now) {
  const deadlineEnd = cairoInstant(addDays(utcDay(term.advisingDeadline), 1));
  const slots = await OfficeHourSlot.find({
    advisor: advisorId,
    term: term._id,
    start: { $gte: from, $lt: to < deadlineEnd ? to : deadlineEnd },
  })
    .sort({ start: 1 })
    .select('start end')
    .lean();
  const taken = new Set(
    (await Appointment.find({ slot: { $in: slots.map((s) => s._id) }, status: { $in: SLOT_TAKING_STATUSES } }).select('slot').lean()).map((m) =>
      String(m.slot)
    )
  );
  return slots.map((s) => ({ ...s, free: !taken.has(String(s._id)) && s.start > now }));
}

/** Google Calendar's "add event" page, filled in (the student saves it with one click in their own Google account). */
function googleCalendarUrl(view, advisorName) {
  const stamp = (d) => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `Advising meeting with ${advisorName}`,
    dates: `${stamp(view.start)}/${stamp(view.end)}`,
    details: `Topic: ${TOPIC_LABELS[view.topic] ?? view.topic}`,
    location: view.place,
  });
  return `https://calendar.google.com/calendar/render?${params}`;
}

// ---------------------------------------------------------------- GET /appointments/my

/**
 * The student's page: { advisor, upcoming, past, canBook, cannotBookReason, advisingDeadline, today, calendar }.
 * upcoming: the booked meeting (or null); past: met / missed / cancelled meetings, newest first.
 */
export const myAppointments = asyncHandler(async (req, res) => {
  const now = new Date();
  const student = req.user;
  const term = await findCurrentTerm();
  const { advisor, reason: advisorReason } = await studentAdvisor(student);

  const meetings = await Appointment.find({ student: student._id })
    .select('slot status topic studentNote cancelledBy cancelledAt createdAt') // never advisorNote / tickedPoints
    .populate('slot', 'start end place')
    .lean();
  const views = meetings.map(studentView);
  const upcoming = views.find((m) => m.status === APPOINTMENT_STATUSES.BOOKED) ?? null;
  const past = views.filter((m) => m.status !== APPOINTMENT_STATUSES.BOOKED).sort((a, b) => new Date(b.start) - new Date(a.start));

  const advisorView = advisor ? { _id: advisor._id, fullName: advisor.fullName, place: await placeOf(advisor._id) } : null;

  // why booking is off (first reason wins)
  let reason = advisorReason;
  if (!reason && !term) reason = 'No current term is set yet, so meetings cannot be booked.';
  if (!reason && isDeadlinePassed(term, 'advising', now)) {
    reason = `Advising closed on ${dayText(utcDay(term.advisingDeadline))}, so meetings can no longer be booked.`;
  }
  if (!reason && upcoming) reason = alreadyBookedText(upcoming.start, now);
  if (!reason) {
    const slots = await advisorSlots(advisor._id, term, now, cairoInstant(addDays(utcDay(term.advisingDeadline), 1)), now);
    if (!slots.some((s) => s.free)) {
      reason = `${advisor.fullName} has no free office hours before advising closes on ${dayText(utcDay(term.advisingDeadline))}. Check back later.`;
    }
  }

  const connected = Boolean(await CalendarConnection.exists({ user: student._id }));
  if (upcoming && connected && advisor) upcoming.googleCalendarUrl = googleCalendarUrl(upcoming, advisor.fullName);

  res.json({
    advisor: advisorView,
    upcoming,
    past,
    canBook: !reason,
    cannotBookReason: reason,
    advisingDeadline: term ? utcDay(term.advisingDeadline) : null,
    today: cairoDay(now),
    meetingMinutes: MEETING_MINUTES,
    calendar: { connected },
  });
});

// ---------------------------------------------------------------- GET /appointments/free-slots?month=YYYY-MM

/**
 * The own advisor's office hours in one month: { month, days: [{ date, slots: [{ _id, start, end }] }], advisingDeadline, today }.
 * Only free, future times before the advising deadline are listed; a day whose times are all booked has slots: [].
 */
export const freeSlots = asyncHandler(async (req, res) => {
  const now = new Date();
  const month = req.query.month || cairoDay(now).slice(0, 7);
  if (!MONTH.test(month)) throw new ApiError(400, 'month must look like 2026-12');
  const term = await findCurrentTerm();
  const { advisor, reason } = await studentAdvisor(req.user);
  if (!term || reason) return res.json({ month, days: [], advisingDeadline: term ? utcDay(term.advisingDeadline) : null, today: cairoDay(now) });

  const first = `${month}-01`;
  const [y, m] = month.split('-').map(Number);
  const nextFirst = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
  const slots = await advisorSlots(advisor._id, term, cairoInstant(first), cairoInstant(nextFirst), now);

  const byDay = new Map();
  for (const s of slots) {
    const date = cairoDay(s.start);
    if (date < cairoDay(now)) continue; // earlier days are just past
    if (!byDay.has(date)) byDay.set(date, []);
    if (s.free) byDay.get(date).push({ _id: s._id, start: s.start, end: s.end });
  }
  res.json({
    month,
    days: [...byDay].map(([date, list]) => ({ date, slots: list })),
    advisingDeadline: utcDay(term.advisingDeadline),
    today: cairoDay(now),
  });
});

// ---------------------------------------------------------------- POST /appointments

/** Books a free time of the student's own advisor. body: { slotId, topic, note }. Returns { appointment }. */
export const bookMeeting = asyncHandler(async (req, res) => {
  const now = new Date();
  const { slotId, topic } = req.body ?? {};
  const note = String(req.body?.note ?? '').trim();
  if (!mongoose.isValidObjectId(slotId)) throw new ApiError(400, 'Pick a time');
  if (!TOPIC_VALUES.includes(topic)) throw new ApiError(400, 'Pick a topic');
  if (note.length > 500) throw new ApiError(400, 'The note can be at most 500 characters');

  const { advisor, reason } = await studentAdvisor(req.user);
  if (reason) throw new ApiError(409, reason);
  const term = await findCurrentTerm();
  if (!term) throw new ApiError(409, 'No current term is set yet, so meetings cannot be booked.');

  const slot = await OfficeHourSlot.findById(slotId).lean();
  const [taken, existing] = await Promise.all([
    slot ? Appointment.exists({ slot: slot._id, status: { $in: SLOT_TAKING_STATUSES } }) : null,
    Appointment.findOne({ student: req.user._id, status: APPOINTMENT_STATUSES.BOOKED }).populate('slot', 'start').lean(),
  ]);
  assertCanBook({ slot, term, advisorId: advisor._id, taken: Boolean(taken), existing }, now);

  let appointment;
  try {
    appointment = await Appointment.create({
      slot: slot._id,
      student: req.user._id,
      advisor: advisor._id,
      term: term._id,
      topic,
      studentNote: note,
    });
  } catch (err) {
    if (err?.code !== 11000) throw err;
    // two clicks at the same moment: the partial unique indexes decide who got it
    if (err.keyPattern?.slot) throw new ApiError(409, 'Someone just booked this time. Pick another one.');
    throw new ApiError(409, 'You already have a booked meeting. Cancel it first if you need another time.');
  }

  await notifyMeetingBooked({ appointment, slot, student: req.user });
  res.status(201).json({ appointment: studentView({ ...appointment.toObject(), slot }), when: slotText(slot.start, slot.end) });
});

// ---------------------------------------------------------------- PATCH /appointments/:id/cancel

/** The student cancels their own booked meeting, until 2 hours before it starts. The time becomes free again. */
export const cancelMyMeeting = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(400, 'Invalid meeting id');
  const meeting = await Appointment.findById(req.params.id).populate('slot', 'start end place').lean();
  if (!meeting || String(meeting.student) !== String(req.user._id)) throw new ApiError(404, 'Meeting not found');
  if (meeting.status !== APPOINTMENT_STATUSES.BOOKED) throw new ApiError(409, `This meeting is already ${meeting.status}.`);
  assertCanCancel(meeting.slot.start);

  const updated = await Appointment.findOneAndUpdate(
    { _id: meeting._id, student: req.user._id, status: APPOINTMENT_STATUSES.BOOKED },
    { $set: { status: APPOINTMENT_STATUSES.CANCELLED, cancelledBy: CANCELLED_BY.STUDENT, cancelledAt: new Date() } },
    { new: true }
  )
    .select('slot status topic studentNote cancelledBy cancelledAt createdAt advisor')
    .populate('slot', 'start end place')
    .lean();
  if (!updated) throw new ApiError(409, 'This meeting changed meanwhile. Refresh the page.');

  await notifyMeetingCancelledByStudent({ appointment: updated, slot: updated.slot, student: req.user });
  res.json({ appointment: studentView(updated) });
});

// ---------------------------------------------------------------- GET /appointments/:id/ics

const icsText = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, (c) => `\\${c}`);
const icsStamp = (d) => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/** An .ics file of the meeting (any calendar app opens it). The student who booked it or the advisor. */
export const meetingIcs = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(400, 'Invalid meeting id');
  const meeting = await Appointment.findById(req.params.id).select('slot student advisor topic status').populate('slot', 'start end place').lean();
  const mine = meeting && [String(meeting.student), String(meeting.advisor)].includes(String(req.user._id));
  if (!mine) throw new ApiError(404, 'Meeting not found');
  if (meeting.status !== APPOINTMENT_STATUSES.BOOKED) throw new ApiError(409, 'Only a booked meeting can be added to a calendar');

  const other = await User.findById(req.user.role === ROLES.STUDENT ? meeting.advisor : meeting.student).select('fullName').lean();
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//GUC Scheduling//Advising appointments//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:appointment-${meeting._id}@guc-scheduling`,
    `DTSTAMP:${icsStamp(new Date())}`,
    `DTSTART:${icsStamp(meeting.slot.start)}`,
    `DTEND:${icsStamp(meeting.slot.end)}`,
    `SUMMARY:${icsText(`Advising meeting with ${other?.fullName ?? 'your advisor'}`)}`,
    `LOCATION:${icsText(meeting.slot.place)}`,
    `DESCRIPTION:${icsText(`Topic: ${TOPIC_LABELS[meeting.topic] ?? meeting.topic}`)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="advising-meeting-${cairoDay(meeting.slot.start)}.ics"`);
  res.send(`${lines.join('\r\n')}\r\n`);
});
