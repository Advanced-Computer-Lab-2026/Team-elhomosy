import mongoose from 'mongoose';
import { StudentSchedule, CourseOffering, SlotChangeRequest } from '../models/index.js';
import { SLOT_CHANGE_STATUSES } from '../models/SlotChangeRequest.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { createNotification } from '../utils/notify.js';
import { NOTIFICATION_TYPES, SLOT_TYPES, STUDENT_TYPES } from '../constants/enums.js';
import { findCurrentTerm, isDeadlinePassed } from '../services/termDeadlines.js';
import { syncSlotChangeWorkflow } from '../services/slotChangeWorkflow.js';
import { studentEntries } from '../services/extraHoursEntries.js'; // hide unsettled extra-hours courses from the student

/**
 * MODULE 7, Sprint 2: an advising student's slot-change requests (reqs 40, 41, 42).
 *
 *   GET   /api/offerings/my-slot-changes                       the whole page in one call: schedule state, groups, requests
 *   POST  /api/offerings/my-slot-changes                       req 40: ask to change ONE assigned group
 *   PATCH /api/offerings/my-slot-changes/:requestId/withdraw   req 42: withdraw a pending request
 *
 * The student never changes a group directly: the request waits for an Advisor or the Coordinator (Module 5).
 * Requests can only be sent while the schedule is "Ready for Student Review" and before the advising deadline.
 * Every route is for advising students only, and a student only ever sees and touches their own requests.
 */

const NOTE_MAX = 500;
const TYPE = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };
const FIELD = { lecture: 'lectureGroup', tutorial: 'tutorialGroup', lab: 'labGroup' };
const sameId = (a, b) => a != null && b != null && String(a) === String(b);
const dayText = (date) => new Date(date).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });

/** Only advising students use these routes (a normal student's schedule comes from a template). */
function assertAdvisingStudent(user) {
  if (user.student?.studentType !== STUDENT_TYPES.ADVISING) {
    throw new ApiError(403, 'Only advising students can ask for slot changes. Your schedule comes from your group template.');
  }
}

/** Can this student ask for changes now? { canRequest, reason }: reason says why not, in a sentence. */
function requestState(schedule, term) {
  if (!schedule) return { canRequest: false, reason: 'You do not have an advising schedule for this term yet.' };
  if (schedule.status === 'draft') return { canRequest: false, reason: 'Your advisor is still preparing your schedule. You can ask for changes once it is ready for your review.' };
  if (schedule.status === 'processed') return { canRequest: false, reason: 'Your schedule has already been processed, so it can no longer be changed here.' };
  if (isDeadlinePassed(term, 'advising')) {
    return { canRequest: false, reason: `The advising deadline passed on ${dayText(term.advisingDeadline)}, so you can no longer ask for changes.` };
  }
  return { canRequest: true, reason: '' };
}

/** One group of an offering as the pages show it. */
const groupView = (group) => ({
  _id: group._id,
  groupNumber: group.groupNumber,
  sessions: (group.sessions ?? []).map((s) => ({ day: s.day, startTime: s.startTime, endTime: s.endTime, room: s.room })),
});

/** The requests (populated with course, offering groups and reviewer) in the shape the page needs. */
function shapeRequests(rows) {
  return rows.map((r) => {
    const find = (id) => {
      const g = id ? r.offering?.groups?.find((x) => sameId(x._id, id)) : null;
      return g ? groupView(g) : null;
    };
    return {
      _id: r._id,
      course: { _id: r.course?._id, code: r.course?.code, name: r.course?.name },
      slotType: r.slotType,
      currentGroup: find(r.currentGroup),
      wantedGroup: find(r.wantedGroup),
      replacementGroup: find(r.replacementGroup),
      note: r.note ?? '',
      status: r.status,
      responseNote: r.responseNote ?? '',
      reviewedBy: r.reviewedBy ? { fullName: r.reviewedBy.fullName, role: r.reviewedBy.role } : null,
      reviewedAt: r.reviewedAt,
      withdrawnAt: r.withdrawnAt,
      createdAt: r.createdAt,
    };
  });
}

const populateRequest = (query) => query.populate('course', 'code name').populate('offering', 'groups').populate('reviewedBy', 'fullName role');

/** The student's advising schedule for the current term, and that term. */
async function loadScheduleAndTerm(studentId) {
  const term = await findCurrentTerm();
  if (!term) throw new ApiError(409, 'No current term is set yet, so there is no schedule to change.');
  const schedule = await StudentSchedule.findOne({ student: studentId, term: term._id, kind: 'advising' });
  return { term, schedule };
}

/** Tells the advisor about a new or withdrawn request. A failed notification never fails the request itself. */
async function tellAdvisor(user, request, type, { title, message }) {
  const advisorId = user.student?.assignedAdvisor;
  if (!advisorId) return;
  try {
    await createNotification({ userId: advisorId, type, title, message, link: `/slot-change-requests/${request._id}` });
  } catch (err) {
    console.error('Could not notify the advisor about a slot-change request:', err.message);
  }
}

// ---------------------------------------------------------------- GET /api/offerings/my-slot-changes   (req 41)

/**
 * Everything the "Schedule changes" page shows:
 *   schedule  the current-term advising schedule with canRequest / reason (null when there is none)
 *   groups    every assigned group (only once the schedule is ready for review or processed; a draft is never revealed)
 *   requests  all of the student's requests, newest first, with status, response and the approved new group
 */
export const getMySlotChanges = asyncHandler(async (req, res) => {
  assertAdvisingStudent(req.user);
  const studentId = req.user._id;

  const { term, schedule } = await loadScheduleAndTerm(studentId).catch((err) => {
    if (err.statusCode === 409) return { term: null, schedule: null };
    throw err;
  });

  const requestRows = await populateRequest(SlotChangeRequest.find({ student: studentId }).sort({ createdAt: -1 })).lean();
  const requests = shapeRequests(requestRows);

  if (!term) {
    return res.json({ schedule: null, groups: [], requests });
  }

  const state = requestState(schedule, term);
  const shapedSchedule = schedule
    ? { _id: schedule._id, status: schedule.status, term: { _id: term._id, name: term.name, advisingDeadline: term.advisingDeadline }, ...state }
    : null;

  let groups = [];
  if (schedule && schedule.status !== 'draft') {
    const offerings = await CourseOffering.find({ _id: { $in: schedule.entries.map((e) => e.offering) } })
      .populate('course', 'code name')
      .lean();
    const byId = new Map(offerings.map((o) => [String(o._id), o]));
    const pending = new Map(
      requestRows.filter((r) => r.status === SLOT_CHANGE_STATUSES.PENDING && sameId(r.schedule, schedule._id)).map((r) => [`${r.course._id}|${r.slotType}`, r._id])
    );

    // only the courses the student can see: an extra-hours course appears once its request is settled (reqs 87, 91, 92)
    const { entries: visibleEntries } = await studentEntries(schedule);
    for (const entry of visibleEntries) {
      const offering = byId.get(String(entry.offering));
      if (!offering) continue;
      for (const slotType of SLOT_TYPES) {
        const group = offering.groups.find((g) => sameId(g._id, entry[FIELD[slotType]]));
        if (!group) continue;
        groups.push({
          course: { _id: offering.course._id, code: offering.course.code, name: offering.course.name },
          offering: offering._id,
          slotType,
          group: groupView(group),
          // the other groups of the same type, for "Which group do you want?" (full ones included)
          options: offering.groups
            .filter((g) => g.type === slotType && !sameId(g._id, group._id))
            .sort((a, b) => a.groupNumber - b.groupNumber)
            .map((g) => ({ ...groupView(g), isFull: g.assignedCount >= g.maxCapacity })),
          pendingRequestId: pending.get(`${offering.course._id}|${slotType}`) ?? null,
        });
      }
    }
  }

  res.json({ schedule: shapedSchedule, groups, requests });
});

// ---------------------------------------------------------------- POST /api/offerings/my-slot-changes   (req 40)

/**
 * Req 40: ask to change ONE assigned group.   body { courseId, slotType, wantedGroup?, note? }
 * Refused, in this order: no schedule / not ready for review (409), advising deadline passed (409), unknown slotType (400),
 * course or group not in the schedule (404), wanted group not another group of this type (400), note over 500 characters (400), already a pending request for it (409).
 */
export const createSlotChangeRequest = asyncHandler(async (req, res) => {
  assertAdvisingStudent(req.user);
  const { courseId, slotType } = req.body ?? {};

  const { term, schedule } = await loadScheduleAndTerm(req.user._id);
  if (!schedule || schedule.status !== 'ready_for_review') {
    throw new ApiError(409, requestState(schedule, term).reason);
  }
  if (isDeadlinePassed(term, 'advising')) throw new ApiError(409, requestState(schedule, term).reason);

  if (!SLOT_TYPES.includes(slotType)) throw new ApiError(400, 'Choose what you want to change: the lecture, the tutorial or the lab.');
  if (!mongoose.isValidObjectId(courseId)) throw new ApiError(400, 'That course is not valid.');

  const { entries: visibleEntries } = await studentEntries(schedule); // a hidden extra-hours course can't be changed yet
  const entry = visibleEntries.find((e) => sameId(e.course, courseId));
  if (!entry) throw new ApiError(404, 'That course is not in your schedule.');
  const offering = await CourseOffering.findById(entry.offering).populate('course', 'code name').lean();
  const currentGroup = offering?.groups.find((g) => sameId(g._id, entry[FIELD[slotType]]));
  if (!offering || !currentGroup) {
    throw new ApiError(404, `You have no ${TYPE[slotType].toLowerCase()} group assigned in ${offering?.course.code ?? 'that course'}, so there is nothing to change.`);
  }

  // optional; a full group is allowed, because a swap chain can free a seat in it
  let wantedGroup = null;
  if (req.body.wantedGroup != null && req.body.wantedGroup !== '') {
    wantedGroup = offering.groups.find((g) => g.type === slotType && sameId(g._id, req.body.wantedGroup));
    if (!wantedGroup) throw new ApiError(400, `Choose a ${slotType} group of ${offering.course.code}.`);
    if (sameId(wantedGroup._id, currentGroup._id)) throw new ApiError(400, 'You are already in that group. Choose a different one.');
  }

  if (req.body.note != null && typeof req.body.note !== 'string') throw new ApiError(400, 'Your note must be text.');
  const note = (req.body.note ?? '').trim();
  if (note.length > NOTE_MAX) throw new ApiError(400, `Your note is too long. Please keep it to ${NOTE_MAX} characters or fewer.`);

  const code = offering.course.code;
  const duplicate = new ApiError(409, `You already have a pending request for your ${code} ${slotType}.`);
  const exists = await SlotChangeRequest.exists({ student: req.user._id, offering: offering._id, slotType, status: SLOT_CHANGE_STATUSES.PENDING });
  if (exists) throw duplicate;

  let created;
  try {
    created = await SlotChangeRequest.create({
      student: req.user._id,
      schedule: schedule._id,
      term: term._id,
      advisor: req.user.student.assignedAdvisor ?? null,
      offering: offering._id,
      course: offering.course._id,
      slotType,
      currentGroup: currentGroup._id,
      wantedGroup: wantedGroup?._id ?? null,
      note,
    });
  } catch (err) {
    if (err?.code === 11000) throw duplicate; // two clicks raced: the unique index let only one through
    throw err;
  }

  await syncSlotChangeWorkflow(req.user._id);
  await tellAdvisor(req.user, created, NOTIFICATION_TYPES.SLOT_CHANGE_SUBMITTED, {
    title: 'New slot-change request',
    message: `${req.user.fullName} asked to change their ${code} ${slotType} (${TYPE[slotType]} ${currentGroup.groupNumber}).`,
  });

  const [request] = shapeRequests([await populateRequest(SlotChangeRequest.findById(created._id)).lean()]);
  res.status(201).json({ request });
});

// ---------------------------------------------------------------- PATCH .../:requestId/withdraw   (req 42)

/** Req 42: withdraw one of MY requests. Only a pending request can be withdrawn. */
export const withdrawSlotChangeRequest = asyncHandler(async (req, res) => {
  assertAdvisingStudent(req.user);
  const { requestId } = req.params;
  if (!mongoose.isValidObjectId(requestId)) throw new ApiError(404, 'Slot-change request not found.');

  // one conditional update: if the advisor decides at the same moment, only one of the two wins
  const withdrawn = await SlotChangeRequest.findOneAndUpdate(
    { _id: requestId, student: req.user._id, status: SLOT_CHANGE_STATUSES.PENDING },
    { $set: { status: SLOT_CHANGE_STATUSES.WITHDRAWN, withdrawnAt: new Date() } },
    { new: true }
  );
  if (!withdrawn) {
    const own = await SlotChangeRequest.exists({ _id: requestId, student: req.user._id });
    if (!own) throw new ApiError(404, 'Slot-change request not found.');
    throw new ApiError(409, 'Only pending requests can be withdrawn.');
  }

  await syncSlotChangeWorkflow(req.user._id);
  const populated = await populateRequest(SlotChangeRequest.findById(withdrawn._id)).lean();
  await tellAdvisor(req.user, withdrawn, NOTIFICATION_TYPES.SLOT_CHANGE_WITHDRAWN, {
    title: 'Slot-change request withdrawn',
    message: `${req.user.fullName} withdrew their request to change their ${populated.course?.code} ${withdrawn.slotType}.`,
  });

  res.json({ request: shapeRequests([populated])[0] });
});
