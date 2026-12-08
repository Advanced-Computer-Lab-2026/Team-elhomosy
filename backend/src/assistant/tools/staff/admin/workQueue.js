import { defineTool, CARD, ACTION_TYPES } from '../../../contracts.js';
import { ApiError } from '../../../../utils/ApiError.js';
import { ROLES } from '../../../../constants/enums.js';
import { adminQueue, ADMIN_TYPES } from '../../../services/workQueue/admin.js';

/**
 * Hey Slotify staff tool: the Administrator's work queue (brief 10.1): term set-up and system health, most urgent first
 * (services/workQueue/admin.js, the same queue as GET /api/work-queue). READ-ONLY.
 */
export default defineTool({
  name: 'admin_work_queue',
  description:
    "The Administrator's to-do list: what is still missing to set up the next term (dates, unpublished or empty offerings, room or " +
    'instructor clashes, courses of the season with no offering, catalogue gaps), deadlines of the current term in the next 7 days, ' +
    'and deactivated accounts (information). Use it for "what do I have to do", "what is left before the term starts".',
  roles: [ROLES.ADMIN],
  input: {
    type: 'object',
    properties: { type: { type: 'string', enum: ADMIN_TYPES }, limit: { type: 'integer', minimum: 1, maximum: 25 } },
    additionalProperties: false,
  },
  async run(input, user) {
    if (user?.role !== ROLES.ADMIN) throw new ApiError(403, "This is the Administrator's work queue"); // the registry checks too
    const queue = await adminQueue({ limit: Number.MAX_SAFE_INTEGER });
    const matching = queue.items.filter((i) => !input.type || i.type === input.type);
    const shown = matching.slice(0, input.limit ?? 10);
    return {
      summary: matching.length
        ? `${matching.length} ${matching.length === 1 ? 'item' : 'items'} (${queue.counts.high} high, ${queue.counts.normal} normal, ${queue.counts.low} low): ${shown.slice(0, 5).map((i) => i.title).join('; ')}.`
        : 'Nothing to do: the next term passes every set-up check and no deadline is close.',
      data: { counts: queue.counts, total: matching.length, items: shown.map(({ type, title, detail, priority, reason, dueDate, link }) => ({ type, title, detail, priority, reason, dueDate, link: link.to })) },
      cards: [{ type: CARD.WORK_QUEUE, title: 'Your to-dos', role: 'admin', items: shown, total: matching.length }],
      actions: shown[0] ? [{ type: ACTION_TYPES.OPEN, label: shown[0].link.label, to: shown[0].link.to }] : [{ type: ACTION_TYPES.OPEN, label: 'Open academic terms', to: '/terms' }],
    };
  },
});
