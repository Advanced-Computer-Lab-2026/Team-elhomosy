import { Term, DeadlineReminder } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { escapeRegex, paging, toArray } from '../utils/query.js';
import { ROLES } from '../constants/enums.js';
import { env } from '../config/env.js';
import { OPEN_STATUSES, daysLeft, dueReminderKey, findOpenSchedules, sendDeadlineReminders } from '../services/deadlineReminders.js';

/**
 * MODULE 2, req 121: reminders before the advising deadline for schedules still open.
 * The reminders go out automatically (services/deadlineReminders.js). This page shows Advisors their own open
 * schedules (the Coordinator sees everyone's) and when they were last reminded; the Coordinator can send the
 * reminders now. Only the Module 2 owner edits this file.
 */

const STATUS_FILTERS = Object.values(OPEN_STATUSES);

/** The next automatic reminder: { daysBefore, on } or null when no other one is coming. */
function nextReminder(term, left, sentKeys) {
  const due = dueReminderKey(left); // the one that applies today, e.g. 'd3'
  let daysBefore = due && !sentKeys.has(due) ? Number(due.slice(1)) : null; // due but not sent yet: goes out at the next check
  if (!daysBefore) daysBefore = [...env.ADVISING_REMINDER_DAYS].filter((d) => d < left && `d${d}` !== due).sort((a, b) => b - a)[0];
  if (!daysBefore) return null;
  // "d days before" starts on the day that leaves d days, counting the deadline day itself
  const on = new Date(new Date(term.advisingDeadline).getTime() - (daysBefore - 1) * 24 * 60 * 60 * 1000);
  return { daysBefore, on };
}

// ---------------------------------------------------------------- GET /api/notifications/deadline-reminders

/**
 *   GET /api/notifications/deadline-reminders?search=&status=not_started,draft,ready_for_review&page=&limit=
 * Advisor: their own advising students; Coordinator: everyone. Schedules of the current term not processed yet.
 * 200 { items, total, page, limit, term, summary: { not_started, draft, ready_for_review, total },
 *       lastReminder: { at, daysLeft, automatic } | null, nextReminder: { daysBefore, on } | null, reminderDays }
 */
export const listDeadlineReminders = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paging(req.query);
  const term = await Term.findOne({ isCurrent: true });
  if (!term) return res.json({ items: [], total: 0, page, limit, term: null, summary: null, lastReminder: null, nextReminder: null, reminderDays: env.ADVISING_REMINDER_DAYS });

  const isAdvisor = req.user.role === ROLES.ADVISOR;
  const all = await findOpenSchedules(term, isAdvisor ? { advisorId: req.user._id } : {});

  const summary = { not_started: 0, draft: 0, ready_for_review: 0, total: all.length };
  for (const r of all) summary[r.status] += 1;

  const statuses = (toArray(req.query.status) ?? []).filter((s) => STATUS_FILTERS.includes(s));
  const search = String(req.query.search ?? '').trim();
  const re = search ? new RegExp(escapeRegex(search), 'i') : null;
  const rows = all.filter(
    (r) =>
      (!statuses.length || statuses.includes(r.status)) &&
      (!re || re.test(r.student.fullName) || re.test(r.student.email) || re.test(r.student.student.studentId ?? ''))
  );

  const reminders = await DeadlineReminder.find({ recipient: req.user._id, term: term._id }).sort({ createdAt: -1 }).lean();
  const last = reminders[0];
  const left = daysLeft(term);

  res.json({
    items: rows.slice(skip, skip + limit).map((r) => ({
      _id: r.student._id,
      scheduleId: r.scheduleId,
      fullName: r.student.fullName,
      email: r.student.email,
      studentId: r.student.student.studentId,
      advisor: r.advisor ? { _id: r.advisor._id, fullName: r.advisor.fullName } : null,
      status: r.status,
    })),
    total: rows.length,
    page,
    limit,
    term: { name: `${term.season} ${term.academicYear}`, advisingDeadline: term.advisingDeadline, daysLeft: left },
    summary,
    lastReminder: last ? { at: last.createdAt, daysLeft: last.daysLeft, automatic: !last.sentBy } : null,
    nextReminder: left > 0 ? nextReminder(term, left, new Set(reminders.map((r) => r.key))) : null,
    reminderDays: env.ADVISING_REMINDER_DAYS,
  });
});

// ---------------------------------------------------------------- POST /api/notifications/deadline-reminders/run

/** Coordinator: remind every advisor with open schedules (and the coordinators) now.  200 { term, daysLeft, openSchedules, advisors, coordinators } */
export const runDeadlineReminders = asyncHandler(async (req, res) => {
  const result = await sendDeadlineReminders({ force: true, sentBy: req.user._id });
  if (result.skipped) throw new ApiError(409, `${result.skipped}, so no reminders were sent.`);
  res.json(result);
});
