import mongoose from 'mongoose';
import { ScheduleActivity, SCHEDULE_ACTION_VALUES } from '../models/ScheduleActivity.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { escapeRegex, paging, toArray } from '../utils/query.js';
import { formatCairo, sendCsv } from '../services/m01-csv.js';

/**
 * MODULE 1 (Sprint 2): schedule activity history, for the Coordinator and the Administrator.
 *   123 view the automatically recorded processing / reopening history (all advising students, or one student)
 *   124 filter by action type and date range
 *   125 search by student ID or staff member's name or GUC email
 *   126 export the displayed history (CSV)
 * Entries are written by logActivity() (utils/activity.js), which Module 9 calls. Read-only here.
 * Only the Module 1 owner edits this file.
 */

/** Parses ?from= / ?to= (ISO timestamps from the browser, already the start / end of the local day). */
function dateBound(value, name) {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw new ApiError(400, `Invalid ${name} date`);
  return d;
}

/** One entry as the pages show it: everything req 123 lists, from the snapshot taken when it happened. */
const entryView = (e) => ({
  _id: e._id,
  student: { _id: e.student?._id ?? e.student, fullName: e.student?.fullName ?? null, studentId: e.studentId },
  action: e.action,
  scheduleVersion: e.scheduleVersion,
  staff: { fullName: e.staffSnapshot.fullName, email: e.staffSnapshot.email, role: e.staffSnapshot.role },
  reason: e.reason ?? null,
  createdAt: e.createdAt,
});

/** Builds the Mongo filter from ?student=&search=&action=&from=&to= (shared by the list and the export). */
function activityFilter(q) {
  const and = [];

  if (q.student) {
    if (!mongoose.isValidObjectId(q.student)) throw new ApiError(400, 'Invalid student id');
    and.push({ student: new mongoose.Types.ObjectId(String(q.student)) });
  }

  const search = String(q.search ?? '').trim();
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    and.push({ $or: [{ studentId: rx }, { 'staffSnapshot.fullName': rx }, { 'staffSnapshot.email': rx }] });
  }

  const actions = toArray(q.action);
  if (actions) {
    const bad = actions.filter((a) => !SCHEDULE_ACTION_VALUES.includes(a));
    if (bad.length) throw new ApiError(400, `Unknown action: ${bad.join(', ')}`);
    and.push({ action: { $in: actions } });
  }

  const from = dateBound(q.from, 'from');
  const to = dateBound(q.to, 'to');
  if (from && to && from > to) throw new ApiError(400, 'The start date must be before the end date');
  if (from || to) and.push({ createdAt: { ...(from && { $gte: from }), ...(to && { $lte: to }) } });

  return and.length ? { $and: and } : {};
}

/**
 *   GET /api/auth/activity-history?student=<userId>&search=&action=processed,reopened&from=&to=&page=&limit=
 *   - student  one student's history (req 123, from their details page); omitted = every advising student
 *   - search   student ID, staff full name or staff GUC email (req 125)
 *   - action   processed | reopened (req 124)
 *   - from/to  date range of the action, inclusive (req 124)
 * Newest first. Returns { items, total, page, limit }.
 */
export const listActivity = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paging(req.query);
  const filter = activityFilter(req.query);
  const [rows, total] = await Promise.all([
    ScheduleActivity.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).populate('student', 'fullName').lean(),
    ScheduleActivity.countDocuments(filter),
  ]);
  res.json({ items: rows.map(entryView), total, page, limit });
});

/** Most rows one export may hold (the whole history is far smaller; this only guards the server). */
export const EXPORT_LIMIT = 10000;

const ACTION_LABELS = { processed: 'Processed', reopened: 'Reopened' };
const ROLE_LABELS = { student: 'Student', advisor: 'Advisor', coordinator: 'Coordinator', admin: 'Administrator' };

/**
 * Req 126: export the displayed schedule activity history as a CSV file.
 *   GET /api/auth/activity-history/export?student=&search=&action=&from=&to=
 * Takes exactly the same search and filters as the list, so the file holds what the page shows (every page of it,
 * not only the current 20 rows), newest first, with every column of req 123.
 */
export const exportActivity = asyncHandler(async (req, res) => {
  const filter = activityFilter(req.query);
  const total = await ScheduleActivity.countDocuments(filter);
  if (total > EXPORT_LIMIT) throw new ApiError(400, `Too many entries to export (${total}). Narrow the filters to ${EXPORT_LIMIT} or fewer.`);

  const rows = await ScheduleActivity.find(filter).sort({ createdAt: -1, _id: -1 }).populate('student', 'fullName').lean();
  const items = rows.map(entryView);

  sendCsv(
    res,
    'activity-history',
    [
      { header: 'Date and time (Cairo)', value: (e) => formatCairo(e.createdAt) },
      { header: 'Student ID', value: (e) => e.student.studentId },
      { header: 'Student name', value: (e) => e.student.fullName ?? '' },
      { header: 'Action', value: (e) => ACTION_LABELS[e.action] ?? e.action },
      { header: 'Schedule version', value: (e) => e.scheduleVersion },
      { header: 'Staff full name', value: (e) => e.staff.fullName },
      { header: 'Staff GUC email', value: (e) => e.staff.email },
      { header: 'Staff role', value: (e) => ROLE_LABELS[e.staff.role] ?? e.staff.role },
      { header: 'Reopening reason', value: (e) => e.reason ?? '' },
    ],
    items
  );
});
