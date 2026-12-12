import { defineTool, CARD, ACTION_TYPES } from '../../../contracts.js';
import { ApiError } from '../../../../utils/ApiError.js';
import { ROLES } from '../../../../constants/enums.js';
import { coordinatorQueue, COORDINATOR_TYPES } from '../../../services/workQueue/coordinator.js';

/**
 * Hey Slotify staff tool: the decisions waiting for the Coordinator, filtered (brief 9.3). The same items as the work queue
 * (the pending-work dashboard's rules, req 122) with each page's `?open=` deep link. READ-ONLY.
 */

/** Pure: the queue items matching { type, olderThanDays, advisorQuery }. */
export function filterDecisions(items, { type, olderThanDays, advisorQuery } = {}) {
  const who = advisorQuery?.trim().toLowerCase();
  return items.filter(
    (i) =>
      (!type || i.type === type) &&
      (olderThanDays === undefined || (i.waitingDays ?? 0) > olderThanDays) &&
      (!who || (i.advisorName ?? '').toLowerCase().includes(who))
  );
}

export default defineTool({
  name: 'coordinator_pending_decisions',
  description:
    'Lists the requests waiting for the Coordinator: slot_change, removal, extra_hours, graduation_plan or exit_exam, optionally ' +
    'only those waiting more than olderThanDays days or sent by an advisor (advisorQuery = part of the name). Each with the ' +
    'student, advisor, waiting days, key facts and a link that opens it. Use it for "which removals has Dr. Mansour sent", ' +
    '"what has waited more than 3 days", "list the pending exit exams".',
  roles: [ROLES.COORDINATOR],
  input: {
    type: 'object',
    properties: {
      type: { type: 'string', enum: COORDINATOR_TYPES },
      olderThanDays: { type: 'integer', minimum: 0, maximum: 365 },
      advisorQuery: { type: 'string', minLength: 2, maxLength: 60 },
      limit: { type: 'integer', minimum: 1, maximum: 25 },
    },
    additionalProperties: false,
  },

  async run(input, user) {
    if (user?.role !== ROLES.COORDINATOR) throw new ApiError(403, 'This list is for the Coordinator'); // the registry checks too
    const { limit = 10 } = input;
    const queue = await coordinatorQueue({ limit: Number.MAX_SAFE_INTEGER });
    const matching = filterDecisions(queue.items, input);
    const shown = matching.slice(0, limit);
    const scope = [input.type, input.olderThanDays !== undefined && `waiting more than ${input.olderThanDays} days`, input.advisorQuery && `from "${input.advisorQuery}"`].filter(Boolean).join(', ');
    return {
      summary: matching.length
        ? `${matching.length} ${matching.length === 1 ? 'request is' : 'requests are'} waiting${scope ? ` (${scope})` : ''}: ${shown.map((i) => `${i.title}${i.waitingDays ? ` (${i.waitingDays} d)` : ''}`).join('; ')}.`
        : `No requests are waiting${scope ? ` (${scope})` : ''}.`,
      data: {
        total: matching.length,
        filter: { type: input.type ?? null, olderThanDays: input.olderThanDays ?? null, advisorQuery: input.advisorQuery ?? null },
        items: shown.map(({ type, title, detail, reference, student, advisorName, waitingDays, priority, reason, link }) => ({ type, title, detail, reference, student: student?.name ?? null, advisor: advisorName, waitingDays, priority, reason, link: link.to })),
      },
      cards: shown.length
        ? [{ type: CARD.LIST, title: 'Waiting for your decision', total: matching.length, items: shown.map((i) => ({ label: i.title, detail: `${i.detail}${i.waitingDays ? ` · waiting ${i.waitingDays} d` : ''}`, status: i.priority, to: i.link.to })) }]
        : undefined,
      actions: shown[0] ? [{ type: ACTION_TYPES.OPEN, label: shown[0].link.label, to: shown[0].link.to }] : [{ type: ACTION_TYPES.OPEN, label: 'Open pending work', to: '/pending-work' }],
    };
  },
});
