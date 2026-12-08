import mongoose from 'mongoose';
import { Course, StudentSchedule, SwapRequest, SWAP_STATUSES, User } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { createNotification, NOTIFICATION_TYPES } from '../utils/notify.js';
import { MAX_CHAIN } from '../services/swapCycles.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { findCurrentTerm, isDeadlinePassed } from '../services/termDeadlines.js';
import { findSwapChains } from '../services/swapChains.js';

/** GET /api/templates/swap-chains  ->  { items, total, page, limit, openRequests }  (Coordinator) */
export const listSwapChains = asyncHandler(async (_req, res) => {
  const term = await findCurrentTerm();
  const { chains, openRequests } = term && !isDeadlinePassed(term, 'swap') ? await findSwapChains(term._id) : { chains: [], openRequests: 0 };
  res.json({ items: chains, total: chains.length, page: 1, limit: chains.length, openRequests });
});

const STALE = 'This chain no longer works. Refresh the page';

/**
 * POST /api/templates/swap-chains/approve { requestIds }  (Coordinator), ids in loop order as GET returns them.
 * Everything is checked again inside ONE transaction, then every student takes the next student's group and slots.
 * All move or none. Seats need no change: each group loses one student and gains one.
 */
export const approveSwapChain = asyncHandler(async (req, res) => {
  const ids = req.body?.requestIds;
  if (!Array.isArray(ids) || ids.length < 2 || ids.length > MAX_CHAIN || new Set(ids.map(String)).size !== ids.length || !ids.every((id) => mongoose.isValidObjectId(id))) {
    throw new ApiError(400, `A chain has 2 to ${MAX_CHAIN} different swap requests`);
  }
  const term = await findCurrentTerm();
  if (!term) throw new ApiError(409, 'No current term is set');
  if (isDeadlinePassed(term, 'swap')) throw new ApiError(403, 'The swap deadline has passed, so swaps can no longer be completed');

  let moved;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      // one at a time: operations inside a transaction must not run in parallel
      const links = [];
      for (const id of ids) {
        const request = await SwapRequest.findOne({ _id: id, term: term._id, status: SWAP_STATUSES.OPEN }).session(session).lean();
        if (!request) throw new ApiError(409, STALE);
        const schedule = await StudentSchedule.findOne({ _id: request.schedule, kind: 'standard', status: 'processed' }).session(session).lean();
        if (!schedule || String(schedule.template) !== String(request.currentGroup.template)) throw new ApiError(409, STALE);
        const courses = await Course.find({ _id: { $in: schedule.entries.map((e) => e.course) } }).select('code').session(session).lean();
        if (courses.map((c) => c.code).sort().join(',') !== request.courseCodes.join(',')) throw new ApiError(409, STALE);
        links.push({ request, schedule });
      }

      const next = (i) => links[(i + 1) % links.length];
      for (const [i, { request }] of links.entries()) {
        const target = String(next(i).request.currentGroup.template);
        const wanted = request.desiredGroups.some((g) => String(g.template) === target);
        if (!wanted || request.courseCodes.join(',') !== next(i).request.courseCodes.join(',')) throw new ApiError(409, STALE);
      }

      const now = new Date();
      moved = [];
      for (const [i, { request, schedule }] of links.entries()) {
        const { schedule: source, request: other } = next(i); // read before any update, so these are the old slots
        const claimed = await SwapRequest.updateOne(
          { _id: request._id, status: SWAP_STATUSES.OPEN },
          { $set: { status: SWAP_STATUSES.COMPLETED, completedAt: now, completedBy: req.user._id } },
          { session }
        );
        const updated = await StudentSchedule.updateOne(
          { _id: schedule._id, version: schedule.version, template: schedule.template },
          { $set: { template: source.template, groupNumber: source.groupNumber, entries: source.entries, processedAt: now }, $inc: { version: 1 } },
          { session }
        );
        if (claimed.modifiedCount !== 1 || updated.modifiedCount !== 1) throw new ApiError(409, STALE);
        await User.updateOne(
          { _id: request.student },
          { $set: { 'student.studyGroup': other.currentGroup.studyGroup, 'student.workflow.status': 'Swap Completed', 'student.workflow.blockingStep': null, 'student.workflow.updatedAt': now } },
          { session }
        );
        moved.push({ student: request.student, from: request.currentGroup.studyGroup, to: other.currentGroup.studyGroup });
      }
    });
  } finally {
    await session.endSession();
  }

  // a failed notification never undoes the swap
  await Promise.allSettled(
    moved.map((m) =>
      createNotification({
        userId: m.student,
        type: NOTIFICATION_TYPES.SWAP_COMPLETED,
        title: 'Swap completed',
        message: `You moved from ${m.from} to ${m.to}. Your schedule was updated.`,
        link: '/my-schedule',
      })
    )
  );
  res.json({ moved: moved.length });
});
