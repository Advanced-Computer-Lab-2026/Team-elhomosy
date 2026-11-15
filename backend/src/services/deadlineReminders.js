import { env } from '../config/env.js';
import { User, Term, StudentSchedule, DeadlineReminder } from '../models/index.js';
import { ROLES, STUDENT_TYPES, NOTIFICATION_TYPES } from '../constants/enums.js';
import { createNotification } from '../utils/notify.js';
import { isDeadlinePassed } from './termDeadlines.js';

/**
 * Module 2 (req 121): reminders before the advising deadline for advising schedules that are still open.
 *
 * "Open" = an active advising student of the current term whose schedule is NOT processed yet:
 *   not_started (no draft yet), draft, or ready_for_review (Module 9's statuses).
 * Each Advisor gets one notification listing their own open schedules; every Coordinator gets one with the totals.
 *
 * Automatic: ADVISING_REMINDER_DAYS (default 30, 14, 7, 3 and 1) days before the deadline (term.advisingDeadline, Module 6
 * req 16; it stays open for the whole deadline day). The check runs when the server starts and every
 * DEADLINE_REMINDER_CHECK_HOURS. Each automatic reminder goes out once per person per term (DeadlineReminder's unique
 * index), so restarts or several servers on the shared database never repeat it.
 * The notifications open Advising Schedules; the dashboards show the open schedules (GET /deadline-reminders).
 */

const DAY_MS = 24 * 60 * 60 * 1000;
export const OPEN_STATUSES = Object.freeze({ NOT_STARTED: 'not_started', DRAFT: 'draft', READY: 'ready_for_review' });
const STATUS_TEXT = { not_started: 'not started', draft: 'draft', ready_for_review: 'ready for student review' };

/** The moment the deadline closes: the END of the deadline day (same rule as services/termDeadlines.js). */
export const closesAt = (term) => new Date(new Date(term.advisingDeadline).getTime() + DAY_MS);

/** Whole days left, counting today: 1 on the deadline day itself, 0 once it has passed. */
export function daysLeft(term, now = new Date()) {
  if (isDeadlinePassed(term, 'advising', now)) return 0;
  return Math.ceil((closesAt(term).getTime() - now.getTime()) / DAY_MS);
}

/** The automatic reminder that applies now ('d3' = the 3-days-before one), or null when none is due yet. */
export function dueReminderKey(left, days = env.ADVISING_REMINDER_DAYS) {
  if (left <= 0) return null;
  const stage = [...days].sort((a, b) => a - b).find((d) => left <= d);
  return stage ? `d${stage}` : null;
}

const deadlineText = (term) =>
  new Date(term.advisingDeadline).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' });
const whenText = (left) => (left === 1 ? 'today' : left === 2 ? 'tomorrow' : `in ${left} days`);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * Every active advising student of the current term whose schedule is not processed, with their schedule status.
 * Returns [{ student, advisor, scheduleId, status }] sorted by name. `advisorId` limits it to one advisor's students.
 */
export async function findOpenSchedules(term, { advisorId } = {}) {
  const filter = { role: ROLES.STUDENT, isActive: true, 'student.studentType': STUDENT_TYPES.ADVISING, 'student.enrollmentStatus': { $ne: 'inactive' } };
  if (advisorId) filter['student.assignedAdvisor'] = advisorId;
  const students = await User.find(filter, 'fullName email student.studentId student.assignedAdvisor')
    .populate('student.assignedAdvisor', 'fullName email')
    .sort({ fullName: 1 })
    .lean();
  const schedules = await StudentSchedule.find({ term: term._id, kind: 'advising', student: { $in: students.map((s) => s._id) } }, 'student status').lean();
  const byStudent = new Map(schedules.map((s) => [String(s.student), s]));

  return students
    .map((student) => {
      const schedule = byStudent.get(String(student._id));
      return { student, advisor: student.student.assignedAdvisor ?? null, scheduleId: schedule?._id ?? null, status: schedule?.status ?? OPEN_STATUSES.NOT_STARTED };
    })
    .filter((row) => row.status !== 'processed');
}

const countBy = (rows) => rows.reduce((acc, r) => ({ ...acc, [r.status]: (acc[r.status] ?? 0) + 1 }), {});
const breakdown = (rows) =>
  Object.entries(countBy(rows))
    .map(([status, n]) => `${n} ${STATUS_TEXT[status]}`)
    .join(', ');

/** Takes the right to send this reminder. False = another server (or an earlier run) already sent it. */
async function claim(recipient, term, key, left, open, sentBy) {
  try {
    await DeadlineReminder.create({ recipient, term: term._id, key, daysLeft: left, openSchedules: open, sentBy });
    return true;
  } catch (err) {
    if (err.code === 11000) return false;
    throw err;
  }
}

function advisorMessage(rows, term, left) {
  const lines = rows.slice(0, 15).map((r) => `• ${r.student.fullName} (${r.student.student.studentId}): ${STATUS_TEXT[r.status]}`);
  if (rows.length > 15) lines.push(`• …and ${rows.length - 15} more`);
  return {
    title: `Advising deadline ${whenText(left)}`,
    message: `${plural(rows.length, 'schedule')} of your advising students ${rows.length === 1 ? 'is' : 'are'} still open (${breakdown(rows)}). The advising deadline is ${deadlineText(term)}.`,
    details:
      `The advising deadline for ${term.season} ${term.academicYear} is ${deadlineText(term)} (${whenText(left)}). ` +
      'After it, draft schedules can no longer be changed and students can no longer ask for slot changes.\n\n' +
      `Schedules still open:\n${lines.join('\n')}\n\nFinish them, mark them ready for student review, and process them before the deadline.`,
  };
}

function coordinatorMessage(rows, term, left, advisorCount) {
  const noAdvisor = rows.filter((r) => !r.advisor).length;
  return {
    title: `Advising deadline ${whenText(left)}`,
    message: `${plural(rows.length, 'advising schedule')} ${rows.length === 1 ? 'is' : 'are'} still open (${breakdown(rows)}). The advising deadline is ${deadlineText(term)}.`,
    details:
      `The advising deadline for ${term.season} ${term.academicYear} is ${deadlineText(term)} (${whenText(left)}).\n\n` +
      `${plural(rows.length, 'schedule')} ${rows.length === 1 ? 'is' : 'are'} not processed yet: ${breakdown(rows)}. ` +
      `${plural(advisorCount, 'advisor')} ${advisorCount === 1 ? 'was' : 'were'} reminded about their own students.` +
      (noAdvisor ? `\n\n${plural(noAdvisor, 'student')} still ${noAdvisor === 1 ? 'has' : 'have'} no advisor: assign one on Advising Students.` : ''),
  };
}

/**
 * Sends the reminders that are due (or, with force, sends them now).
 * Returns { term, deadline, daysLeft, key, openSchedules, advisors, coordinators, alreadySent } or { skipped, ... }.
 */
export async function sendDeadlineReminders({ force = false, sentBy = null, now = new Date() } = {}) {
  const term = await Term.findOne({ isCurrent: true });
  if (!term) return { skipped: 'There is no current term' };
  const left = daysLeft(term, now);
  const base = { term: `${term.season} ${term.academicYear}`, deadline: term.advisingDeadline, daysLeft: left };
  if (left <= 0) return { ...base, skipped: 'The advising deadline has passed' };

  const key = force ? `manual-${now.getTime()}` : dueReminderKey(left);
  if (!key) return { ...base, skipped: `No reminder is due yet (the first one is ${Math.max(...env.ADVISING_REMINDER_DAYS)} days before the deadline)` };

  const rows = await findOpenSchedules(term);
  const result = { ...base, key, openSchedules: rows.length, advisors: 0, coordinators: 0, alreadySent: 0 };
  if (!rows.length) return result;

  const sender = 'GUC Scheduling (automatic)';
  const byAdvisor = new Map();
  for (const row of rows) {
    if (!row.advisor) continue;
    const id = String(row.advisor._id);
    if (!byAdvisor.has(id)) byAdvisor.set(id, { advisor: row.advisor, rows: [] });
    byAdvisor.get(id).rows.push(row);
  }

  for (const { advisor, rows: own } of byAdvisor.values()) {
    if (!(await claim(advisor._id, term, key, left, own.length, sentBy))) {
      result.alreadySent += 1;
      continue;
    }
    await createNotification({
      userId: advisor._id,
      type: NOTIFICATION_TYPES.ADVISING_DEADLINE_REMINDER,
      ...advisorMessage(own, term, left),
      sender,
      link: '/advising-schedules',
    });
    result.advisors += 1;
  }

  const coordinators = await User.find({ role: ROLES.COORDINATOR, isActive: true }, '_id').lean();
  for (const c of coordinators) {
    if (!(await claim(c._id, term, key, left, rows.length, sentBy))) {
      result.alreadySent += 1;
      continue;
    }
    await createNotification({
      userId: c._id,
      type: NOTIFICATION_TYPES.ADVISING_DEADLINE_REMINDER,
      ...coordinatorMessage(rows, term, left, byAdvisor.size),
      sender,
      link: '/advising-schedules',
    });
    result.coordinators += 1;
  }
  return result;
}

let timer = null;

/** Called once by server.js after the database connects. */
export function startDeadlineReminderJob() {
  if (timer || env.NODE_ENV === 'test') return;
  const run = async () => {
    try {
      const r = await sendDeadlineReminders();
      if (r.advisors || r.coordinators) console.log(`Advising deadline reminders (${r.term}, ${r.key}): ${r.advisors} advisors, ${r.coordinators} coordinators`);
    } catch (err) {
      console.error('Advising deadline reminder check failed:', err.message);
    }
  };
  setTimeout(run, 8_000).unref(); // shortly after start-up, after the probation check
  if (env.DEADLINE_REMINDER_CHECK_HOURS > 0) {
    timer = setInterval(run, env.DEADLINE_REMINDER_CHECK_HOURS * 60 * 60_000);
    timer.unref();
  } else {
    timer = true;
  }
}
