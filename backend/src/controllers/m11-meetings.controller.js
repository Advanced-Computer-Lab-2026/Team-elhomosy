import mongoose from 'mongoose';
import { Appointment, APPOINTMENT_STATUSES, SLOT_TAKING_STATUSES, User } from '../models/index.js';
import { ROLES, STUDENT_TYPES } from '../constants/enums.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { findCurrentTerm } from '../services/termDeadlines.js';
import { cairoDay, cairoTime } from '../services/appointmentRules.js';
import { buildBrief } from '../services/advisingBrief.js';

/**
 * MODULE 11, slice 4: the advisor's Meetings tab: the list, one meeting with its brief, the note and "missed".
 * Notes, ticked points and the brief are for the meeting's advisor (and the Coordinator, read only): never the student.
 */

const MAX_NOTE = 1000;
const MAX_POINTS = 20;
const SHOWN = [APPOINTMENT_STATUSES.BOOKED, APPOINTMENT_STATUSES.MET, APPOINTMENT_STATUSES.MISSED]; // cancelled ones free the time

const row = (m) => ({
  _id: m._id,
  student: { _id: m.student?._id, fullName: m.student?.fullName ?? 'Deleted account' },
  topic: m.topic,
  status: m.status,
  start: m.slot.start,
  end: m.slot.end,
  place: m.slot.place,
  date: cairoDay(m.slot.start),
  from: cairoTime(m.slot.start),
  to: cairoTime(m.slot.end),
  started: m.slot.start <= new Date(),
  hasNote: Boolean(m.advisorNote || m.tickedPoints?.length),
});

/** GET /appointments/meetings?search= -> { today, upcoming, past, counts, today: "YYYY-MM-DD" } (the advisor's own). */
export const listMeetings = asyncHandler(async (req, res) => {
  const term = await findCurrentTerm();
  if (!term) throw new ApiError(409, 'No current term is set. Ask an administrator to create one.');
  const meetings = (
    await Appointment.find({ advisor: req.user._id, term: term._id, status: { $in: SHOWN } })
      .populate('slot', 'start end place')
      .populate('student', 'fullName')
      .lean()
  ).filter((m) => m.slot);

  const search = String(req.query.search ?? '').trim().toLowerCase();
  const rows = meetings.map(row).filter((m) => !search || m.student.fullName.toLowerCase().includes(search));
  const todayDay = cairoDay(new Date());
  const byStart = (a, b) => a.start - b.start;

  const assigned = await User.find({ role: ROLES.STUDENT, 'student.studentType': STUDENT_TYPES.ADVISING, 'student.assignedAdvisor': req.user._id, isActive: true })
    .select('_id')
    .lean();
  const booked = new Set(meetings.map((m) => String(m.student?._id)));

  res.json({
    todayDay,
    today: rows.filter((m) => m.date === todayDay).sort(byStart),
    upcoming: rows.filter((m) => m.date > todayDay).sort(byStart),
    past: rows.filter((m) => m.date < todayDay).sort((a, b) => b.start - a.start),
    counts: {
      open: meetings.filter((m) => m.status === APPOINTMENT_STATUSES.BOOKED).length,
      students: assigned.length,
      studentsBooked: assigned.filter((a) => booked.has(String(a._id))).length,
    },
  });
});

/** The meeting behind :id that this user may read: its own advisor, or the Coordinator. */
async function loadMeeting(id, user) {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid meeting id');
  const meeting = await Appointment.findById(id).populate('slot', 'start end place');
  if (!meeting || !meeting.slot || !SLOT_TAKING_STATUSES.includes(meeting.status)) throw new ApiError(404, 'This meeting no longer exists');
  if (user.role === ROLES.ADVISOR && String(meeting.advisor) !== String(user._id)) throw new ApiError(403, 'This meeting is with another advisor');
  return meeting;
}

async function present(meeting) {
  const student = await User.findById(meeting.student);
  if (!student) throw new ApiError(404, 'This student no longer exists');
  const term = await findCurrentTerm();
  const brief = await buildBrief(student, term, { topic: meeting.topic });
  const s = student.student;
  return {
    meeting: {
      ...row({ ...meeting.toObject(), student: { _id: student._id, fullName: student.fullName }, slot: meeting.slot }),
      studentNote: meeting.studentNote,
      advisorNote: meeting.advisorNote,
      tickedPoints: meeting.tickedPoints,
      details: { studentId: s.studentId, major: s.major, semester: s.currentSemester, gpa: s.gpa },
    },
    brief,
  };
}

/** GET /appointments/meetings/:id -> { meeting, brief } */
export const getMeeting = asyncHandler(async (req, res) => {
  res.json(await present(await loadMeeting(req.params.id, req.user)));
});

/**
 * PATCH /appointments/meetings/:id/note  { advisorNote, tickedPoints }
 * Saves the note. Once the meeting has started, saving also closes it as "met".
 */
export const saveMeetingNote = asyncHandler(async (req, res) => {
  const meeting = await loadMeeting(req.params.id, req.user);
  const note = String(req.body?.advisorNote ?? '').trim();
  const points = Array.isArray(req.body?.tickedPoints) ? req.body.tickedPoints.map((p) => String(p).slice(0, 300)).slice(0, MAX_POINTS) : [];
  if (note.length > MAX_NOTE) throw new ApiError(400, `The note can be at most ${MAX_NOTE} characters`);
  if (!note && points.length === 0) throw new ApiError(400, 'Tick a talking point or write a note first');

  meeting.advisorNote = note;
  meeting.tickedPoints = points;
  if (meeting.slot.start <= new Date()) meeting.status = APPOINTMENT_STATUSES.MET;
  await meeting.save();
  res.json(await present(meeting));
});

/** PATCH /appointments/meetings/:id/missed : only after it started, and only while it is still open. */
export const markMissed = asyncHandler(async (req, res) => {
  const meeting = await loadMeeting(req.params.id, req.user);
  if (meeting.status !== APPOINTMENT_STATUSES.BOOKED) throw new ApiError(409, 'This meeting is already closed');
  if (meeting.slot.start > new Date()) throw new ApiError(409, 'A meeting can be marked missed only after it starts');
  meeting.status = APPOINTMENT_STATUSES.MISSED;
  await meeting.save();
  res.json(await present(meeting));
});
