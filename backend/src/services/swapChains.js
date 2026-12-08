import { Course, StudentSchedule, SwapRequest, SWAP_STATUSES } from '../models/index.js';
import { findCycles, pickDisjoint, compareChains } from './swapCycles.js';

/**
 * MODULE 8: the swap chains that exist right now in one term. Nothing is stored: they are worked out on every call.
 * A request takes part when it is Open and its student still has a processed schedule, in the group they asked from,
 * with the same courses. Only students with exactly the same course codes can be in one chain.
 */
export async function findSwapChains(termId) {
  const requests = await SwapRequest.find({ term: termId, status: SWAP_STATUSES.OPEN })
    .populate('student', 'fullName student.studentId')
    .lean();
  const schedules = await StudentSchedule.find({ _id: { $in: requests.map((r) => r.schedule) }, kind: 'standard', status: 'processed' }).lean();
  const scheduleById = new Map(schedules.map((s) => [String(s._id), s]));
  const courses = await Course.find({ _id: { $in: schedules.flatMap((s) => s.entries.map((e) => e.course)) } }).select('code').lean();
  const codeById = new Map(courses.map((c) => [String(c._id), c.code]));

  const bySubjects = new Map(); // "CSEN 701,CSEN 703" -> moves
  for (const request of requests) {
    const schedule = scheduleById.get(String(request.schedule));
    if (!request.student || !schedule || String(schedule.template) !== String(request.currentGroup.template)) continue;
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

  const chains = [...bySubjects.values()].flatMap((moves) => pickDisjoint(findCycles(moves))).sort(compareChains);
  const label = (g) => ({ studyGroup: g.studyGroup, groupNumber: g.groupNumber });

  return {
    openRequests: requests.length,
    chains: chains.map((moves) => ({
      id: moves.map((m) => m.id).join('-'),
      courseCodes: moves[0].request.courseCodes,
      // in loop order: each student takes the place of the next one
      moves: moves.map((m, i) => ({
        requestId: m.id,
        student: { _id: m.request.student._id, fullName: m.request.student.fullName, studentId: m.request.student.student?.studentId },
        from: label(m.request.currentGroup),
        to: label(moves[(i + 1) % moves.length].request.currentGroup),
        requestedAt: m.createdAt,
      })),
    })),
  };
}
