import { Course, StudentSchedule, SwapRequest, SWAP_STATUSES } from '../models/index.js';
import { findCycles } from './swapCycles.js';

/**
 * MODULE 8: the swap chains that exist right now in one term. Chains are not stored: they are worked out on every call
 * from the Open swap requests. A request takes part when its student is active and still has a processed schedule, in the
 * group they asked from, with the same courses. Only students with exactly the same course codes can be in one chain.
 *
 * Every loop is listed (a request can be in several loops), except the ones a student declined. The students pick which
 * loop to accept; the acceptance is kept on their request as the loop's `key`. Because the key is built from the requests
 * in the loop, it changes when anyone withdraws or the loop changes, so old acceptances stop counting by themselves.
 */

/** The loop's key: its request ids in loop order, starting from the smallest id (the same loop always gives the same key). */
export function chainKey(requestIds) {
  const ids = requestIds.map(String);
  const start = ids.indexOf([...ids].sort()[0]);
  return [...ids.slice(start), ...ids.slice(0, start)].join('-');
}

export async function findSwapChains(termId) {
  const requests = await SwapRequest.find({ term: termId, status: SWAP_STATUSES.OPEN })
    .populate('student', 'fullName isActive student.studentId')
    .lean();
  const schedules = await StudentSchedule.find({ _id: { $in: requests.map((r) => r.schedule) }, kind: 'standard', status: 'processed' }).lean();
  const scheduleById = new Map(schedules.map((s) => [String(s._id), s]));
  const courses = await Course.find({ _id: { $in: schedules.flatMap((s) => s.entries.map((e) => e.course)) } }).select('code').lean();
  const codeById = new Map(courses.map((c) => [String(c._id), c.code]));

  const bySubjects = new Map(); // "CSEN 701,CSEN 703" -> moves
  for (const request of requests) {
    const schedule = scheduleById.get(String(request.schedule));
    if (!request.student || request.student.isActive === false || !schedule || String(schedule.template) !== String(request.currentGroup.template)) continue;
    const key = schedule.entries.map((e) => codeById.get(String(e.course))).sort().join(',');
    if (key !== request.courseCodes.join(',')) continue;

    if (!bySubjects.has(key)) bySubjects.set(key, []);
    for (const wanted of request.desiredGroups) {
      bySubjects.get(key).push({
        id: String(request._id),
        from: String(request.currentGroup.template),
        to: String(wanted.template),
        createdAt: request.createdAt,
        request,
      });
    }
  }

  const label = (g) => ({ template: g.template, studyGroup: g.studyGroup, groupNumber: g.groupNumber });
  const chains = [];
  for (const moves of bySubjects.values()) {
    for (const cycle of findCycles(moves)) {
      const key = chainKey(cycle.map((m) => m.id));
      // a loop one of its students declined is gone for everybody
      if (cycle.some((m) => (m.request.declinedChains ?? []).includes(key))) continue;
      chains.push({
        key,
        courseCodes: cycle[0].request.courseCodes,
        // in loop order: each student takes the place of the next one
        moves: cycle.map((m, i) => ({
          requestId: m.id,
          studentId: String(m.request.student._id),
          student: { _id: m.request.student._id, fullName: m.request.student.fullName, studentId: m.request.student.student?.studentId },
          from: label(m.request.currentGroup),
          to: label(cycle[(i + 1) % cycle.length].request.currentGroup),
          accepted: m.request.chainAcceptedKey === key,
          requestedAt: m.createdAt,
        })),
      });
    }
  }
  return { openRequests: requests.length, chains };
}

/** The chains one student is part of (as `findSwapChains` gives them). */
export async function findChainsOf(termId, studentId) {
  const { chains } = await findSwapChains(termId);
  return chains.filter((c) => c.moves.some((m) => m.studentId === String(studentId)));
}
