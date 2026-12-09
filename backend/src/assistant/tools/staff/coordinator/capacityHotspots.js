import { defineTool, CARD, ACTION_TYPES } from '../../../contracts.js';
import { ApiError } from '../../../../utils/ApiError.js';
import { ROLES } from '../../../../constants/enums.js';
import { Term } from '../../../../models/index.js';
import { findCurrentTerm } from '../../../../services/termDeadlines.js';
import { DEFAULT_THRESHOLD, termHotspots } from '../../../services/workQueue/capacity.js';

/**
 * Hey Slotify staff tool: full and nearly full groups (brief 9.7). Reqs 75-76: groups show "remaining capacities", seats are
 * taken atomically. Capacity = the offering group's maxCapacity / assignedCount. READ-ONLY.
 * Not available: pending slot changes that WANT a group (no target-group field in this branch); only requests leaving it.
 */

const ID = '^[0-9a-fA-F]{24}$';

export default defineTool({
  name: 'coordinator_capacity_hotspots',
  description:
    'Groups (lecture / tutorial / lab) that are full or at least thresholdPercent full (default 90) in the current term or termId: ' +
    'course, type, group number, seats left, and how many pending slot-change requests are leaving each. Use it for "which groups ' +
    'are full", "any capacity problems", "which tutorials are almost full".',
  roles: [ROLES.COORDINATOR],
  input: {
    type: 'object',
    properties: { thresholdPercent: { type: 'integer', minimum: 50, maximum: 100 }, termId: { type: 'string', pattern: ID } },
    additionalProperties: false,
  },

  async run(input, user) {
    if (user?.role !== ROLES.COORDINATOR) throw new ApiError(403, 'Capacity hot spots are for the Coordinator'); // the registry checks too
    const threshold = input.thresholdPercent ?? DEFAULT_THRESHOLD;
    const term = input.termId ? await Term.findById(input.termId).lean() : await findCurrentTerm().lean();
    if (!term) throw new ApiError(404, input.termId ? 'Term not found' : 'No current term is set');
    const { hot, groups } = await termHotspots(term._id, threshold);
    const full = hot.filter((h) => h.full);
    const name = `${term.season} ${term.academicYear}`;
    const shown = hot.slice(0, 25);
    return {
      summary: hot.length
        ? `${name}: ${hot.length} of ${groups} groups are at ${threshold}% or more (${full.length} full). Fullest: ${shown.slice(0, 5).map((h) => `${h.course} ${h.type} ${h.groupNumber} (${h.assigned}/${h.capacity})`).join(', ')}.`
        : `${name}: no group is at ${threshold}% or more of its capacity (${groups} groups checked).`,
      data: { term: name, thresholdPercent: threshold, groupsChecked: groups, hot: hot.length, full: full.length, groups: shown, note: 'Pending slot changes that want a group are not recorded; pendingLeaving counts requests leaving it.' },
      cards: shown.length
        ? [{ type: CARD.LIST, title: `Groups at ${threshold}%+ (${name})`, total: hot.length, items: shown.map((h) => ({ label: `${h.course} ${h.type} ${h.groupNumber}`, detail: `${h.assigned}/${h.capacity} · ${h.seatsLeft} seats left${h.pendingLeaving ? ` · ${h.pendingLeaving} pending leaving` : ''}`, status: h.full ? 'full' : `${h.percent}%` })) }]
        : undefined,
      actions: [{ type: ACTION_TYPES.OPEN, label: 'Open schedule templates', to: '/templates' }],
    };
  },
});
