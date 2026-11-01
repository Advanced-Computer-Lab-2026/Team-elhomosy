import mongoose from 'mongoose';
import { CourseOffering } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';

/**
 * MODULE 7 (SHARED): the ONLY place that changes a group's seat count (assignedCount).
 *   Module 7  reqs 76-78   assign / change / remove a student's group in a draft schedule
 *   Module 5  req 48       approving a slot-change request moves the student's seat
 *   Module 8  req 37       whole-schedule swaps
 *
 *   await assignSlot({ offeringId, groupId });                     // take one seat   (409 if the group is full)
 *   await releaseSlot({ offeringId, groupId });                    // give one seat back
 *   await moveSlot({ offeringId, fromGroupId, toGroupId });        // both at once     (409 if the new group is full)
 *
 * WHY THIS IS SAFE: each function is ONE update on the offering document, with the "is there still a seat?"
 * check INSIDE the update. MongoDB checks and changes a single document in one step, so two advisors can never
 * both take the last seat, and a move can never take the new seat without giving back the old one.
 * All three accept an optional `session` if the caller wants them inside a transaction.
 */

const toId = (v) => new mongoose.Types.ObjectId(String(v));

// "the group with this _id exists in offering.groups AND matches `cond`" (used inside $expr)
const groupWhere = (id, cond) => ({
  $gt: [{ $size: { $filter: { input: '$groups', as: 'g', cond: { $and: [{ $eq: ['$$g._id', id] }, cond] } } } }, 0],
});
const HAS_ROOM = { $lt: ['$$g.assignedCount', '$$g.maxCapacity'] };
const HAS_STUDENTS = { $gt: ['$$g.assignedCount', 0] };

const TYPE = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };

/** An update changed nothing: find out why and throw a clear error (404 missing, 409 full or empty). */
async function explainFailure({ offeringId, toGroupId, fromGroupId, session }) {
  const offering = await CourseOffering.findById(offeringId).populate('course', 'code').session(session ?? null).lean();
  if (!offering) throw new ApiError(404, 'Offering not found');
  const find = (id) => offering.groups.find((g) => String(g._id) === String(id));
  const name = (g) => `${offering.course?.code ?? 'This course'} ${TYPE[g.type] ?? g.type} ${g.groupNumber}`;
  const to = find(toGroupId);
  const from = fromGroupId ? find(fromGroupId) : null;
  if (!to || (fromGroupId && !from)) throw new ApiError(404, 'Group not found in this offering');
  if (to.assignedCount >= to.maxCapacity) {
    throw new ApiError(409, `${name(to)} is full (${to.assignedCount}/${to.maxCapacity} seats). Choose another group`);
  }
  if (from && from.assignedCount <= 0) throw new ApiError(409, `${name(from)} has no students to move`);
  throw new ApiError(409, 'The seat counts changed at the same moment. Please try again');
}

/** Take one seat in a group. Throws 409 when it is full. */
export async function assignSlot({ offeringId, groupId, session }) {
  const g = toId(groupId);
  const res = await CourseOffering.updateOne(
    { _id: toId(offeringId), $expr: groupWhere(g, HAS_ROOM) },
    { $inc: { 'groups.$[g].assignedCount': 1 } },
    { arrayFilters: [{ 'g._id': g }], session }
  );
  if (res.modifiedCount !== 1) await explainFailure({ offeringId, toGroupId: groupId, session });
}

/**
 * Give one seat back. Never goes below 0: releasing from an already empty group changes nothing and returns false
 * (it means the counts were already out of step, which is safer to ignore than to make negative).
 */
export async function releaseSlot({ offeringId, groupId, session }) {
  const g = toId(groupId);
  const res = await CourseOffering.updateOne(
    { _id: toId(offeringId), $expr: groupWhere(g, HAS_STUDENTS) },
    { $inc: { 'groups.$[g].assignedCount': -1 } },
    { arrayFilters: [{ 'g._id': g }], session }
  );
  if (res.modifiedCount === 1) return true;
  const offering = await CourseOffering.findById(offeringId).session(session ?? null).lean();
  if (!offering) throw new ApiError(404, 'Offering not found');
  if (!offering.groups.some((x) => String(x._id) === String(groupId))) throw new ApiError(404, 'Group not found in this offering');
  return false;
}

/**
 * Move a student from one group to another group of the SAME offering, in ONE step:
 * the new group gains a seat and the old one loses a seat together, or nothing changes at all.
 * Throws 409 when the new group is full. The caller checks that both groups are of the same type.
 */
export async function moveSlot({ offeringId, fromGroupId, toGroupId, session }) {
  if (String(fromGroupId) === String(toGroupId)) return;
  const to = toId(toGroupId);
  const from = toId(fromGroupId);
  const res = await CourseOffering.updateOne(
    { _id: toId(offeringId), $expr: { $and: [groupWhere(to, HAS_ROOM), groupWhere(from, HAS_STUDENTS)] } },
    { $inc: { 'groups.$[to].assignedCount': 1, 'groups.$[from].assignedCount': -1 } },
    { arrayFilters: [{ 'to._id': to }, { 'from._id': from }], session }
  );
  if (res.modifiedCount !== 1) await explainFailure({ offeringId, toGroupId, fromGroupId, session });
}