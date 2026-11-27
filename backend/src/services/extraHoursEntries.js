import mongoose from 'mongoose';
import { ExtraHoursRequest, SETTLEMENT_STATUSES, StudentSchedule, User } from '../models/index.js';
import { SCHEDULE_ACTIONS } from '../models/ScheduleActivity.js';
import { NOTIFICATION_TYPES } from '../constants/enums.js';
import { logActivity } from '../utils/activity.js';
import { createNotification } from '../utils/notify.js';
import { releaseSlot } from './seats.js';

/**
 * SHARED (Modules 3, 6, 7, 8, 9, 2): extra-hours courses in an advising schedule (reqs 63, 80, 81, 83, 87, 91, 92, 96, 102).
 *
 * A course beyond the allowance is added to the DRAFT together with its extra-hours request: the schedule entry has
 * `extraHoursRequest` set, and its groups are assigned like any other course (seats taken through services/seats.js).
 * The entry's state is ALWAYS read from that request, never stored on the schedule:
 *
 *   active   no linked request, or the request is settled (paid or deferred: activatedAt set) and not refunded / cancelled
 *   pending  the request is waiting for the Coordinator, approved and awaiting the payment choice, or its payment failed
 *   gone     the request was rejected, withdrawn, refunded or cancelled
 *
 * Students see ACTIVE entries only (studentEntries); staff see every entry with its request (staffEntryInfo).
 * When a request is rejected / withdrawn / refunded / cancelled, removeExtraHoursEntries takes its courses out of a draft
 * or ready schedule (seats released, history row, advisor notified). A PROCESSED schedule is never changed here: the
 * hours are revoked and the advisor and Coordinator are told to reopen it with a reason (req 82); validateSchedule shows it.
 */

export const ENTRY_STATE = Object.freeze({ ACTIVE: 'active', PENDING: 'pending', GONE: 'gone' });
const REVOKED = [SETTLEMENT_STATUSES.CANCELLED, SETTLEMENT_STATUSES.REFUNDED];
const FIELDS = ['lectureGroup', 'tutorialGroup', 'labGroup'];
const idOf = (x) => (x?._id ?? x ?? null);

/** The state of one extra-hours request, as its linked schedule entries see it. A missing request counts as gone. */
export function requestState(request) {
  if (!request) return ENTRY_STATE.GONE;
  if (request.status === 'rejected' || request.status === 'withdrawn') return ENTRY_STATE.GONE;
  if (REVOKED.includes(request.settlementStatus)) return ENTRY_STATE.GONE;
  if (request.activatedAt) return ENTRY_STATE.ACTIVE;
  return ENTRY_STATE.PENDING;
}

/** The linked requests of these schedule entries, as Map requestId -> request (reference, status, settlement, hours). */
export async function linkedRequests(entries = [], { session = null } = {}) {
  const ids = [...new Set(entries.map((e) => idOf(e.extraHoursRequest)).filter(Boolean).map(String))];
  if (!ids.length) return new Map();
  const list = await ExtraHoursRequest.find({ _id: { $in: ids } }, 'reference status settlementStatus activatedAt courses.course courses.creditHours')
    .session(session)
    .lean();
  return new Map(list.map((r) => [String(r._id), r]));
}

/** One entry's state, given the Map from linkedRequests. */
export function entryState(entry, requests) {
  const id = idOf(entry.extraHoursRequest);
  if (!id) return ENTRY_STATE.ACTIVE;
  return requestState(requests.get(String(id)));
}

/**
 * What a STUDENT may see of a schedule: only the active entries, and how many linked requests are approved but not
 * settled yet (awaiting the payment choice, or their payment failed), for "1 extra-hours course will appear here after
 * you settle it in Extra hours". A request still waiting for the Coordinator is not counted.
 */
export async function studentEntries(schedule, { session = null } = {}) {
  const entries = schedule?.entries ?? [];
  const requests = await linkedRequests(entries, { session });
  const visible = entries.filter((e) => entryState(e, requests) === ENTRY_STATE.ACTIVE);
  const unsettled = [...requests.values()].filter((r) => r.status === 'approved' && requestState(r) === ENTRY_STATE.PENDING);
  const hiddenCourses = entries.filter((e) => {
    const r = requests.get(String(idOf(e.extraHoursRequest)));
    return r && r.status === 'approved' && requestState(r) === ENTRY_STATE.PENDING;
  }).length;
  return { entries: visible, unsettledCourses: hiddenCourses, unsettledRequests: unsettled.length };
}

/** For STAFF views: { reference, status, settlementStatus, state } of an entry's request, or null for a normal course. */
export function staffEntryInfo(entry, requests) {
  const id = idOf(entry.extraHoursRequest);
  if (!id) return null;
  const r = requests.get(String(id));
  return r
    ? { _id: r._id, reference: r.reference ?? null, status: r.status, settlementStatus: r.settlementStatus ?? null, state: requestState(r) }
    : { _id: id, reference: null, status: null, settlementStatus: null, state: ENTRY_STATE.GONE };
}

/**
 * The hours of the linked requests that are still pending (they cover their own courses until they are settled).
 * skipCourseIds: courses whose hours don't count in the schedule anyway (req 60: bachelor humanities), left out here too.
 */
export function pendingLinkedHours(entries, requests, skipCourseIds = []) {
  const skip = new Set(skipCourseIds.map(String));
  const seen = new Set();
  let hours = 0;
  for (const e of entries) {
    const id = String(idOf(e.extraHoursRequest) ?? '');
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const r = requests.get(id);
    if (r && requestState(r) === ENTRY_STATE.PENDING) hours += (r.courses ?? []).filter((c) => !skip.has(String(c.course?._id ?? c.course))).reduce((s, c) => s + (c.creditHours ?? 0), 0);
  }
  return hours;
}

const WHY = { rejected: 'rejected', withdrawn: 'withdrawn', refunded: 'refunded', cancelled: 'cancelled' };

/**
 * The request was rejected (req 87), withdrawn (req 96), refunded or its deferred charge cancelled (req 102): take its
 * courses out of the student's schedule(s).
 *   draft / ready_for_review  the entries are removed and their seats released, in ONE transaction (the schedule update
 *                             is conditional on the version, so a concurrent edit can't be overwritten); one
 *                             "extra_hours_removed" history row with the reason; the advisor is notified, and the student
 *                             too when the course was visible to them (it was settled before a refund / cancellation).
 *   processed                 NOT changed (req 82: only a reopen with a reason changes it). The hours are revoked already;
 *                             the advisor and every Coordinator are told to reopen it; validateSchedule reports the course.
 * why: 'rejected' | 'withdrawn' | 'refunded' | 'cancelled'. actor: the staff user who caused it. Never throws for the
 * notifications; a failure to update the schedule is thrown so the caller's response says so.
 */
export async function removeExtraHoursEntries(request, { why, actor }) {
  const requestId = idOf(request);
  const reqDoc = await ExtraHoursRequest.findById(requestId).populate('courses.course', 'code').lean();
  const reference = reqDoc?.reference ?? 'An extra-hours request';
  const wasVisible = why === 'refunded' || why === 'cancelled'; // settled before, so the student could see the course
  const schedules = await StudentSchedule.find({ 'entries.extraHoursRequest': requestId })
    .populate('entries.course', 'code')
    .populate('student', 'fullName student.studentId student.assignedAdvisor')
    .lean();
  const results = [];

  for (const schedule of schedules) {
    const linked = schedule.entries.filter((e) => String(e.extraHoursRequest) === String(requestId));
    const codes = linked.map((e) => e.course?.code).filter(Boolean);
    const courseText = codes.join(', ') || 'its course';

    if (schedule.status === 'processed') {
      results.push({ schedule: schedule._id, removed: false, codes });
      await notifyStaffToReopen(schedule, { reference, courseText, why, actor });
      continue;
    }

    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const updated = await StudentSchedule.updateOne(
          { _id: schedule._id, version: schedule.version, status: { $ne: 'processed' } },
          { $pull: { entries: { extraHoursRequest: requestId } }, $inc: { version: 1 } },
          { session }
        );
        if (updated.modifiedCount !== 1) throw new Error('The schedule changed at the same moment. Please try again');
        for (const e of linked) {
          for (const f of FIELDS) if (e[f]) await releaseSlot({ offeringId: e.offering, groupId: e[f], session });
        }
        await logActivity({
          student: schedule.student._id,
          action: SCHEDULE_ACTIONS.EXTRA_HOURS_REMOVED,
          scheduleVersion: schedule.version + 1,
          performedBy: actor,
          reason: `${reference} was ${WHY[why] ?? why}: ${courseText} removed from the schedule`,
          session,
        });
      });
    } finally {
      await session.endSession();
    }
    results.push({ schedule: schedule._id, removed: true, codes });

    const advisorId = schedule.student?.student?.assignedAdvisor;
    const studentName = schedule.student?.fullName ?? 'the student';
    await Promise.allSettled([
      advisorId &&
        createNotification({
          userId: advisorId,
          type: NOTIFICATION_TYPES.EXTRA_HOURS_COURSE_REMOVED,
          title: 'Extra-hours course removed',
          message: `${reference} for ${studentName} was ${WHY[why] ?? why}, so ${courseText} was removed from the schedule and its seats were released.`,
          link: `/advising-students/${schedule.student._id}`,
          sender: actor?.fullName ? `${actor.fullName}` : undefined,
        }),
      wasVisible &&
        createNotification({
          userId: schedule.student._id,
          type: NOTIFICATION_TYPES.EXTRA_HOURS_COURSE_REMOVED,
          title: 'Extra-hours course removed',
          message: `${courseText} was removed from your schedule because ${reference} was ${WHY[why] ?? why}.`,
          link: '/my-schedule',
          sender: actor?.fullName ? `${actor.fullName}` : undefined,
        }),
    ]);
  }
  return results;
}

/** A processed schedule keeps the course (req 82): tell the advisor and every Coordinator to reopen it with a reason. */
async function notifyStaffToReopen(schedule, { reference, courseText, why, actor }) {
  const coordinators = await User.find({ role: 'coordinator', isActive: true }).select('_id').lean();
  const to = [schedule.student?.student?.assignedAdvisor, ...coordinators.map((c) => c._id)].filter(Boolean);
  const studentName = schedule.student?.fullName ?? 'the student';
  await Promise.allSettled(
    [...new Set(to.map(String))].map((userId) =>
      createNotification({
        userId,
        type: NOTIFICATION_TYPES.EXTRA_HOURS_COURSE_REMOVED,
        title: 'Reopen a processed schedule',
        message: `${reference} for ${studentName} was ${WHY[why] ?? why}, but ${courseText} is still in the processed schedule. Reopen it with a reason and remove the course.`,
        link: `/advising-students/${schedule.student._id}`,
        sender: actor?.fullName ? `${actor.fullName}` : undefined,
      })
    )
  );
}
