import { ScheduleActivity, SCHEDULE_ACTIONS } from '../models/ScheduleActivity.js';
import { User } from '../models/User.js';
import { ApiError } from './ApiError.js';

/**
 * Records one schedule processing / reopening action in the activity history (req 123).
 * Module 9 calls this right after it processes or reopens an advising student's schedule:
 *
 *   import { logActivity } from '../utils/activity.js';
 *   await logActivity({ student, action: 'processed', scheduleVersion: schedule.version, performedBy: req.user });
 *   await logActivity({ student, action: 'reopened', scheduleVersion: schedule.version, performedBy: req.user, reason });
 *
 *   student      the student's User document or _id
 *   action       'processed' | 'reopened' | 'back_to_draft'  (SCHEDULE_ACTIONS in models/ScheduleActivity.js)
 *   performedBy  the staff User doing it (usually req.user) or their _id
 *   reason       required when action is 'reopened' or 'back_to_draft'
 *   session      optional Mongo session, if you log inside a transaction
 *
 * The staff member's name, email and role and the student ID are COPIED into the entry, so the history stays
 * correct after an advisor is removed (req 12) or an account changes. Returns the created entry.
 */
export async function logActivity({ student, action, scheduleVersion, performedBy, reason, session } = {}) {
  if (!Object.values(SCHEDULE_ACTIONS).includes(action)) throw new ApiError(400, `Unknown activity action: ${action}`);
  if ((action === SCHEDULE_ACTIONS.REOPENED || action === SCHEDULE_ACTIONS.BACK_TO_DRAFT || action === SCHEDULE_ACTIONS.EXTRA_HOURS_REMOVED) && !reason?.trim()) throw new ApiError(400, 'A reason is required');
  if (!Number.isInteger(scheduleVersion) || scheduleVersion < 1) throw new ApiError(400, 'scheduleVersion must be a positive whole number');

  const [studentDoc, staffDoc] = await Promise.all([asUser(student, 'fullName student.studentId'), asUser(performedBy, 'fullName email role')]);
  if (!studentDoc?.student?.studentId) throw new ApiError(404, 'Student not found for the activity history');
  if (!staffDoc) throw new ApiError(404, 'Staff member not found for the activity history');

  const [entry] = await ScheduleActivity.create(
    [
      {
        student: studentDoc._id,
        studentId: studentDoc.student.studentId,
        action,
        scheduleVersion,
        performedBy: staffDoc._id,
        staffSnapshot: { fullName: staffDoc.fullName, email: staffDoc.email, role: staffDoc.role },
        ...(reason?.trim() && { reason: reason.trim() }),
      },
    ],
    session ? { session } : undefined
  );
  return entry;
}

/** A full User document is used as is; an id is loaded. */
async function asUser(value, fields) {
  if (!value) return null;
  if (value.fullName && value._id) return value;
  return User.findById(value._id ?? value, fields).lean();
}
