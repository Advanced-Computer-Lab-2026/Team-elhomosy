import mongoose from 'mongoose';
import { User, OfficeHourSlot, Appointment, APPOINTMENT_STATUSES, SLOT_TAKING_STATUSES } from '../models/index.js';
import { AppointmentReminder } from '../models/AppointmentReminder.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { paging, studentSearch } from '../utils/query.js';
import { findCurrentTerm } from '../services/termDeadlines.js';
import { addDays, cairoDay, cairoInstant, dayText, utcDay } from '../services/appointmentRules.js';
import { remindStudentToBook, remindAdvisorToAddOfficeHours } from '../services/appointmentReminders.js';
import { ROLES, STUDENT_TYPES } from '../constants/enums.js';

/**
 * MODULE 11, slice 3: the coordinator's view of every advising student's meeting this term, and "Remind".
 *
 * A student's appointment status is DERIVED (never stored), first match wins:
 *   met                      a met meeting this term
 *   booked                   a booked meeting this term
 *   cant_book                no advisor (or the advisor left the advising system), or the advisor has no free future
 *                            office hours before the advising deadline
 *   cancelled_not_rebooked   a cancelled meeting this term and nothing booked since
 *   no_booking               none of the above
 */

export const OVERVIEW_STATUSES = Object.freeze({
  MET: 'met',
  BOOKED: 'booked',
  CANT_BOOK: 'cant_book',
  CANCELLED: 'cancelled_not_rebooked',
  NO_BOOKING: 'no_booking',
});
const TABS = ['all', 'not_met', 'booked', 'met'];
const inTab = (tab, status) =>
  tab === 'all' || (tab === 'not_met' && status !== OVERVIEW_STATUSES.MET) || (tab !== 'not_met' && status === tab);

/** The advisor ids (strings) that still have at least one free, future time before the advising deadline. */
async function advisorsWithFreeTimes(advisorIds, term, now) {
  if (advisorIds.length === 0) return new Set();
  const deadlineEnd = cairoInstant(addDays(utcDay(term.advisingDeadline), 1));
  if (deadlineEnd <= now) return new Set();
  const slots = await OfficeHourSlot.find({ advisor: { $in: advisorIds }, term: term._id, start: { $gt: now, $lt: deadlineEnd } })
    .select('advisor')
    .lean();
  const taken = new Set(
    (await Appointment.find({ slot: { $in: slots.map((s) => s._id) }, status: { $in: SLOT_TAKING_STATUSES } }).select('slot').lean()).map((a) =>
      String(a.slot)
    )
  );
  return new Set(slots.filter((s) => !taken.has(String(s._id))).map((s) => String(s.advisor)));
}

/**
 * Builds one row per student: { _id, student, advisor, status, date, lastRemindedAt, remindedToday }.
 * students: lean Users with fullName, email, student.studentId, student.assignedAdvisor.
 */
async function overviewRows(students, term, now) {
  const ids = students.map((s) => s._id);
  const advisorIds = [...new Set(students.map((s) => s.student?.assignedAdvisor).filter(Boolean).map(String))];

  const [meetings, advisors, reminders, withFree] = await Promise.all([
    Appointment.find({ term: term._id, student: { $in: ids } }).select('student status slot').populate('slot', 'start').lean(),
    User.find({ _id: { $in: advisorIds } }).select('fullName isActive advisor.inAdvisingSystem').lean(),
    AppointmentReminder.find({ term: term._id, student: { $in: ids } }).select('student lastRemindedAt').lean(),
    advisorsWithFreeTimes(advisorIds, term, now),
  ]);
  const advisorById = new Map(advisors.map((a) => [String(a._id), a]));
  const reminderOf = new Map(reminders.map((r) => [String(r.student), r.lastRemindedAt]));
  const meetingsOf = new Map();
  for (const m of meetings) {
    const k = String(m.student);
    if (!meetingsOf.has(k)) meetingsOf.set(k, []);
    meetingsOf.get(k).push(m);
  }
  const today = cairoDay(now);
  const latest = (list) => list.sort((a, b) => new Date(b.slot?.start ?? 0) - new Date(a.slot?.start ?? 0))[0];

  return students.map((s) => {
    const own = meetingsOf.get(String(s._id)) ?? [];
    const advisor = s.student?.assignedAdvisor ? advisorById.get(String(s.student.assignedAdvisor)) : null;
    const advisorActive = Boolean(advisor && advisor.isActive && advisor.advisor?.inAdvisingSystem);
    const met = latest(own.filter((m) => m.status === APPOINTMENT_STATUSES.MET));
    const booked = own.find((m) => m.status === APPOINTMENT_STATUSES.BOOKED);

    let status;
    let date = null;
    if (met) {
      status = OVERVIEW_STATUSES.MET;
      date = met.slot?.start ?? null;
    } else if (booked) {
      status = OVERVIEW_STATUSES.BOOKED;
      date = booked.slot?.start ?? null;
    } else if (!advisorActive || !withFree.has(String(advisor._id))) status = OVERVIEW_STATUSES.CANT_BOOK;
    else if (own.some((m) => m.status === APPOINTMENT_STATUSES.CANCELLED)) status = OVERVIEW_STATUSES.CANCELLED;
    else status = OVERVIEW_STATUSES.NO_BOOKING;

    const lastRemindedAt = reminderOf.get(String(s._id)) ?? null;
    return {
      _id: s._id,
      student: { _id: s._id, fullName: s.fullName, email: s.email, studentId: s.student?.studentId ?? '' },
      advisor: advisor ? { _id: advisor._id, fullName: advisor.fullName, inAdvisingSystem: advisorActive } : null,
      status,
      date,
      lastRemindedAt,
      remindedToday: Boolean(lastRemindedAt && cairoDay(lastRemindedAt) === today),
    };
  });
}

const ADVISING_STUDENTS = { role: ROLES.STUDENT, 'student.studentType': STUDENT_TYPES.ADVISING, isActive: true };
const STUDENT_FIELDS = 'fullName email student.studentId student.assignedAdvisor';

// ---------------------------------------------------------------- GET /appointments/overview

/**
 * ?tab=all|not_met|booked|met&search=&page=&limit=10
 * -> { items, total, page, limit, counts: { all, not_met, booked, met }, term, advisingDeadline }
 * counts follow the search (not the tab), like the Students page's tab counts.
 */
export const appointmentsOverview = asyncHandler(async (req, res) => {
  const now = new Date();
  const tab = TABS.includes(req.query.tab) ? req.query.tab : 'all';
  const { page, limit, skip } = paging(req.query, { defaultLimit: 10 });
  const term = await findCurrentTerm();
  if (!term) {
    return res.json({ items: [], total: 0, page, limit, counts: { all: 0, not_met: 0, booked: 0, met: 0 }, term: null, advisingDeadline: null });
  }

  const students = await User.find({ ...ADVISING_STUDENTS, ...studentSearch(req.query.search) })
    .select(STUDENT_FIELDS)
    .sort({ fullName: 1 })
    .lean();
  const rows = await overviewRows(students, term, now);

  const counts = { all: rows.length, not_met: 0, booked: 0, met: 0 };
  for (const r of rows) {
    if (r.status === OVERVIEW_STATUSES.MET) counts.met += 1;
    else counts.not_met += 1;
    if (r.status === OVERVIEW_STATUSES.BOOKED) counts.booked += 1;
  }
  const shown = rows.filter((r) => inTab(tab, r.status));

  res.json({
    items: shown.slice(skip, skip + limit),
    total: shown.length,
    page,
    limit,
    counts,
    term: { _id: term._id, name: term.name },
    advisingDeadline: utcDay(term.advisingDeadline),
  });
});

// ---------------------------------------------------------------- POST /appointments/remind/:studentId

/**
 * Reminds about one advising student's meeting: the ADVISOR when the student can't book (no free office hours),
 * otherwise the STUDENT. At most once per student per day (Cairo). -> { reminded: 'student' | 'advisor', to, lastRemindedAt }
 */
export const remindAboutMeeting = asyncHandler(async (req, res) => {
  const now = new Date();
  if (!mongoose.isValidObjectId(req.params.studentId)) throw new ApiError(400, 'Invalid student id');
  const term = await findCurrentTerm();
  if (!term) throw new ApiError(409, 'No current term is set yet.');

  const student = await User.findOne({ _id: req.params.studentId, ...ADVISING_STUDENTS }).select(STUDENT_FIELDS).lean();
  if (!student) throw new ApiError(404, 'Advising student not found');
  const [row] = await overviewRows([student], term, now);

  if (row.status === OVERVIEW_STATUSES.MET) throw new ApiError(409, `${student.fullName} already met their advisor this term.`);
  if (row.status === OVERVIEW_STATUSES.BOOKED) throw new ApiError(409, `${student.fullName} already has a booked meeting.`);
  if (row.remindedToday) throw new ApiError(409, `${student.fullName} was already reminded today. You can remind again tomorrow.`);

  const toAdvisor = row.status === OVERVIEW_STATUSES.CANT_BOOK;
  if (toAdvisor && !row.advisor) throw new ApiError(409, `${student.fullName} has no advisor yet. Assign one first.`);
  if (toAdvisor && !row.advisor.inAdvisingSystem) {
    throw new ApiError(409, `${row.advisor.fullName} is no longer in the advising system. Assign ${student.fullName} a new advisor first.`);
  }

  // claim today's reminder first (atomic), so two clicks can't both notify
  const startOfToday = cairoInstant(cairoDay(now));
  let reminder;
  try {
    reminder = await AppointmentReminder.findOneAndUpdate(
      { student: student._id, term: term._id, $or: [{ lastRemindedAt: { $lt: startOfToday } }, { lastRemindedAt: { $exists: false } }] },
      { $set: { lastRemindedAt: now, lastTarget: toAdvisor ? 'advisor' : 'student', remindedBy: req.user._id }, $inc: { count: 1 } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
  } catch (err) {
    if (err?.code === 11000) throw new ApiError(409, `${student.fullName} was already reminded today. You can remind again tomorrow.`);
    throw err;
  }

  const deadlineText = dayText(utcDay(term.advisingDeadline));
  const ctx = { student, advisor: row.advisor, deadlineText, coordinator: req.user };
  try {
    if (toAdvisor) await remindAdvisorToAddOfficeHours(ctx);
    else await remindStudentToBook(ctx);
  } catch (err) {
    // the notification failed: give today's reminder back so the coordinator can try again
    await AppointmentReminder.updateOne({ _id: reminder._id }, { $set: { lastRemindedAt: row.lastRemindedAt ?? new Date(0) }, $inc: { count: -1 } });
    throw err;
  }

  res.json({
    reminded: toAdvisor ? 'advisor' : 'student',
    to: toAdvisor ? row.advisor.fullName : student.fullName,
    lastRemindedAt: reminder.lastRemindedAt,
  });
});
