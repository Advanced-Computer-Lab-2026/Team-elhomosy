import { CourseOffering, SlotChangeRequest, SLOT_CHANGE_STATUSES } from '../../../models/index.js';

/**
 * Hey Slotify work queues: groups that are full or nearly full in one term (reqs 75-78: remaining capacity =
 * maxCapacity - assignedCount, the offering group's own fields). READ-ONLY.
 *
 * Not derivable in this branch: which pending slot-change requests WANT a group (SlotChangeRequest stores only the group
 * the student is leaving, `currentGroup`, and the `replacementGroup` chosen when it is approved). So only the pending
 * requests LEAVING each hot group are counted.
 */

export const DEFAULT_THRESHOLD = 90;
const CAP = 500;

/** Pure: the hot groups of these offerings, fullest first. offerings: [{ _id, course: { code, name }, groups }] */
export function hotspotsOf(offerings, thresholdPercent = DEFAULT_THRESHOLD) {
  const out = [];
  for (const o of offerings) {
    for (const g of o.groups ?? []) {
      if (!(g.maxCapacity > 0)) continue;
      const used = g.assignedCount ?? 0;
      const percent = Math.round((used / g.maxCapacity) * 100);
      if (percent < thresholdPercent) continue;
      out.push({
        offeringId: String(o._id),
        groupId: String(g._id),
        course: o.course?.code ?? '?',
        courseName: o.course?.name ?? '',
        type: g.type,
        groupNumber: g.groupNumber,
        assigned: used,
        capacity: g.maxCapacity,
        seatsLeft: Math.max(0, g.maxCapacity - used),
        percent,
        full: used >= g.maxCapacity,
      });
    }
  }
  return out.sort((a, b) => b.percent - a.percent || a.seatsLeft - b.seatsLeft || a.course.localeCompare(b.course));
}

/** The hot groups of a term, each with how many pending slot-change requests are leaving it. */
export async function termHotspots(termId, thresholdPercent = DEFAULT_THRESHOLD) {
  const offerings = await CourseOffering.find({ term: termId }, 'course groups').populate('course', 'code name').limit(CAP).lean();
  const hot = hotspotsOf(offerings, thresholdPercent);
  if (!hot.length) return { hot, groups: offerings.reduce((n, o) => n + (o.groups?.length ?? 0), 0) };
  const leaving = await SlotChangeRequest.find({ term: termId, status: SLOT_CHANGE_STATUSES.PENDING, currentGroup: { $in: hot.map((h) => h.groupId) } }, 'currentGroup')
    .limit(CAP)
    .lean();
  const count = new Map();
  for (const r of leaving) count.set(String(r.currentGroup), (count.get(String(r.currentGroup)) ?? 0) + 1);
  for (const h of hot) h.pendingLeaving = count.get(h.groupId) ?? 0;
  return { hot, groups: offerings.reduce((n, o) => n + (o.groups?.length ?? 0), 0) };
}
