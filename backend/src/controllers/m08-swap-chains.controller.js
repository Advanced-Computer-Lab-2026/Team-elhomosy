import mongoose from 'mongoose';
import { Course, StudentSchedule, SwapRequest, SWAP_STATUSES, User } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { createNotification, NOTIFICATION_TYPES } from '../utils/notify.js';
import { MAX_CHAIN } from '../services/swapCycles.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { findCurrentTerm, isDeadlinePassed } from '../services/termDeadlines.js';
import { findChainsOf } from '../services/swapChains.js';
import { forStudent, presentTemplate } from './m08-templates.controller.js';

/**
 * Swap chains (Module 8, normal students). A chain is a loop of 2 to 4 open swap requests: X takes Y's group, Y takes Z's,
 * Z takes X's. The students in a loop see it on Swap Groups > Chains and each one accepts or declines it. When EVERY
 * student in the loop has accepted, the swap runs by itself (one transaction: everybody moves or nobody). No coordinator.
 */

const STALE = 'This chain no longer works. Refresh the page';
const link = '/swap-groups?tab=chains';

async function openTerm() {
  const term = await findCurrentTerm();
  if (!term) throw new ApiError(409, 'No current term is set');
  if (isDeadlinePassed(term, 'swap')) throw new ApiError(403, 'The swap deadline has passed, so swaps can no longer be completed');
  return term;
}

/** What the page shows for one chain: nobody's name (only groups), "isMe" marks the logged-in student. */
async function presentChain(chain, userId, weeks) {
  const me = chain.moves.find((m) => m.studentId === String(userId));
  if (!weeks.has(String(me.to.template))) {
    const group = await presentTemplate(me.to.template);
    weeks.set(String(me.to.template), group ? forStudent(group).entries : []);
  }
  return {
    key: chain.key,
    size: chain.moves.length,
    members: chain.moves.map((m) => ({ isMe: m.studentId === String(userId), from: m.from.studyGroup, to: m.to.studyGroup, accepted: m.accepted })),
    acceptedCount: chain.moves.filter((m) => m.accepted).length,
    iAccepted: me.accepted,
    myFrom: me.from.studyGroup,
    myTo: me.to.studyGroup,
    schedule: weeks.get(String(me.to.template)), // my week after the swap: the group I would move into
  };
}

/** GET /api/templates/swap-chains/mine -> { items, total }: every chain the logged-in student is part of, fewest students first. */
export const listMySwapChains = asyncHandler(async (req, res) => {
  const term = await findCurrentTerm();
  if (!term || isDeadlinePassed(term, 'swap')) return res.json({ items: [], total: 0 });
  const chains = (await findChainsOf(term._id, req.user._id)).sort((a, b) => a.moves.length - b.moves.length);
  const weeks = new Map();
  const items = [];
  for (const chain of chains) items.push(await presentChain(chain, req.user._id, weeks)); // one at a time: shared cache
  res.json({ items, total: items.length });
});

/** The requests of a chain this student is in, or an error when the chain is gone (someone withdrew, moved, declined...). */
async function myChain(term, userId, key) {
  const chain = (await findChainsOf(term._id, userId)).find((c) => c.key === key);
  if (!chain) throw new ApiError(409, STALE);
  return chain;
}

/** POST /api/templates/swap-chains/:key/accept: my yes. The last yes runs the swap. -> { completed, acceptedCount, size } */
export const acceptSwapChain = asyncHandler(async (req, res) => {
  const term = await openTerm();
  const chain = await myChain(term, req.user._id, req.params.key);
  const mine = chain.moves.find((m) => m.studentId === String(req.user._id));
  const marked = await SwapRequest.updateOne(
    { _id: mine.requestId, student: req.user._id, status: SWAP_STATUSES.OPEN },
    { $set: { chainAcceptedKey: chain.key, chainAcceptedAt: new Date() } }
  );
  if (marked.matchedCount !== 1) throw new ApiError(409, STALE);

  // everybody else's yes is read again now, so two last students answering at the same moment cannot both be missed
  const fresh = await myChain(term, req.user._id, chain.key);
  const acceptedCount = fresh.moves.filter((m) => m.accepted).length;
  if (acceptedCount < fresh.moves.length) {
    await Promise.allSettled(
      fresh.moves
        .filter((m) => m.studentId !== String(req.user._id))
        .map((m) =>
          createNotification({
            userId: m.studentId,
            type: NOTIFICATION_TYPES.SWAP_REQUEST_OPEN,
            title: 'A student accepted your swap chain',
            message: `${acceptedCount} of ${fresh.moves.length} students have accepted. It runs when everyone does.`,
            link,
          })
        )
    );
    return res.json({ completed: false, acceptedCount, size: fresh.moves.length });
  }
  await executeSwapChain(fresh, req.user._id);
  res.json({ completed: true, acceptedCount, size: fresh.moves.length, myGroup: mine.to.studyGroup });
});

/** POST /api/templates/swap-chains/:key/withdraw-accept: take my yes back (only before the swap ran). */
export const withdrawChainAccept = asyncHandler(async (req, res) => {
  const term = await openTerm();
  await myChain(term, req.user._id, req.params.key);
  await SwapRequest.updateOne(
    { student: req.user._id, term: term._id, status: SWAP_STATUSES.OPEN, chainAcceptedKey: req.params.key },
    { $set: { chainAcceptedKey: null, chainAcceptedAt: null } }
  );
  res.json({ ok: true });
});

/** POST /api/templates/swap-chains/:key/decline: this loop is cancelled for everybody; every request stays open for other loops. */
export const declineSwapChain = asyncHandler(async (req, res) => {
  const term = await openTerm();
  const chain = await myChain(term, req.user._id, req.params.key);
  await SwapRequest.updateMany(
    { _id: { $in: chain.moves.map((m) => m.requestId) }, status: SWAP_STATUSES.OPEN },
    { $addToSet: { declinedChains: chain.key }, $set: { chainAcceptedKey: null, chainAcceptedAt: null } }
  );
  await Promise.allSettled(
    chain.moves
      .filter((m) => m.studentId !== String(req.user._id))
      .map((m) =>
        createNotification({
          userId: m.studentId,
          type: NOTIFICATION_TYPES.SWAP_REQUEST_OPEN,
          title: 'A swap chain was declined',
          message: 'One student declined a chain you were in. Your swap request is still open for other chains.',
          link,
        })
      )
  );
  res.json({ ok: true });
});

/**
 * Runs a chain once every student in it has accepted. Everything is checked again inside ONE transaction, then every student
 * takes the next student's group and slots. All move or none. Seats need no change: each group loses one student and gains one.
 */
export async function executeSwapChain(chain, actorId) {
  const ids = chain.moves.map((m) => m.requestId);
  if (ids.length < 2 || ids.length > MAX_CHAIN) throw new ApiError(400, `A chain has 2 to ${MAX_CHAIN} different swap requests`);
  const term = await openTerm();

  let moved;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      // one at a time: operations inside a transaction must not run in parallel
      const links = [];
      for (const id of ids) {
        const request = await SwapRequest.findOne({ _id: id, term: term._id, status: SWAP_STATUSES.OPEN, chainAcceptedKey: chain.key }).session(session).lean();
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
          { $set: { status: SWAP_STATUSES.COMPLETED, completedAt: now, completedBy: actorId } },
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
        message: `Everyone in your swap chain accepted. You moved from ${m.from} to ${m.to}. Your schedule was updated.`,
        link: '/my-schedule',
      })
    )
  );
  return moved;
}

/** Tells the other students of every chain a new request just made possible (called after a swap request is sent). */
export async function notifyNewChains(termId, student) {
  const chains = await findChainsOf(termId, student._id);
  const others = new Set();
  for (const chain of chains) for (const m of chain.moves) if (m.studentId !== String(student._id)) others.add(m.studentId);
  const mine = chains.length;
  await Promise.allSettled([
    ...(mine
      ? [
          createNotification({
            userId: student._id,
            type: NOTIFICATION_TYPES.SWAP_REQUEST_OPEN,
            title: mine === 1 ? 'A swap chain is available' : `${mine} swap chains are available`,
            message: 'Students in other groups want to trade places with you. Open Chains to accept one.',
            link,
          }),
        ]
      : []),
    ...[...others].map((userId) =>
      createNotification({
        userId,
        type: NOTIFICATION_TYPES.SWAP_REQUEST_OPEN,
        title: 'A new swap chain is available',
        message: 'A swap request just made a chain possible for you. Open Chains to accept it.',
        link,
      })
    ),
  ]);
}
