import { defineTool, CARD, ACTION_TYPES } from '../../../contracts.js';
import { ApiError } from '../../../../utils/ApiError.js';
import { ROLES } from '../../../../constants/enums.js';
import { coordinatorQueue, COORDINATOR_TYPES } from '../../../services/workQueue/coordinator.js';

/**
 * Hey Slotify staff tool (Person B): the Coordinator's work queue, for questions like
 * "What's waiting for me?", "What should I do first?", "How many extra-hours requests are pending?".
 * READ-ONLY: it calls coordinatorQueue(), which only reads the database.
 */

const PRIORITIES = ['high', 'normal', 'low'];
const TYPE_WORDS = {
  slot_change: 'slot changes',
  removal: 'mandatory-course removals',
  extra_hours: 'extra-hours requests',
  graduation_plan: 'graduation plans',
  exit_exam: 'exit exams',
};
const DEFAULT_LIMIT = 10;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export default defineTool({
  name: 'coordinator_work_queue',
  description:
    "Lists the requests waiting for the Coordinator's decision: slot changes, mandatory-course removals, extra-hours requests, " +
    'graduation plans and exit exams, most urgent first, with how long each has waited and why it is urgent. ' +
    'Use it for "what is waiting for me", "what should I do first", "anything urgent", "how many extra-hours requests are pending" ' +
    'or "what has waited the longest". Set type or priority only when the question asks for one kind.',
  roles: [ROLES.COORDINATOR],
  input: {
    type: 'object',
    properties: {
      type: { type: 'string', enum: COORDINATOR_TYPES, description: 'Only this kind of request' },
      priority: { type: 'string', enum: PRIORITIES, description: 'Only items of this urgency' },
      limit: { type: 'integer', minimum: 1, maximum: 25, description: 'How many items to list (default 10)' },
    },
    additionalProperties: false,
  },

  async run(input, user) {
    if (user?.role !== ROLES.COORDINATOR) throw new ApiError(403, 'This is the Coordinator’s work queue'); // the registry checks too
    const { type, priority, limit = DEFAULT_LIMIT } = input;

    const queue = await coordinatorQueue({ limit: Number.MAX_SAFE_INTEGER });
    const matching = queue.items.filter((i) => (!type || i.type === type) && (!priority || i.priority === priority));
    const shown = matching.slice(0, limit);

    const byType = Object.fromEntries(COORDINATOR_TYPES.map((t) => [t, queue.items.filter((i) => i.type === t).length]));
    const { counts } = queue;
    const oldest = matching.reduce((a, b) => ((b.waitingDays ?? 0) > (a?.waitingDays ?? -1) ? b : a), null);

    // The facts the model answers from. Every number it says must come from here.
    const data = {
      counts, // the whole queue: { high, normal, low, total }
      byType, // the whole queue, per kind of request
      filter: { type: type ?? null, priority: priority ?? null },
      matching: matching.length,
      oldest: oldest ? { title: oldest.title, waitingDays: oldest.waitingDays } : null,
      items: shown.map(({ type: t, title, detail, reference, waitingDays, dueDate, priority: p, reason }) => ({
        type: t, title, detail, reference, waitingDays, dueDate, priority: p, reason,
      })),
    };

    // e.g. "(high priority, extra-hours requests)" when the question asked for one kind
    const scope = [priority && `${priority} priority`, type && TYPE_WORDS[type]].filter(Boolean).join(', ');
    const scopeText = scope ? ` (${scope})` : '';
    const summary =
      matching.length === 0
        ? `No requests are waiting for your decision${scopeText}.`
        : `${matching.length} ${matching.length === 1 ? 'request is' : 'requests are'} waiting for your decision${scopeText}. ` +
          `Whole queue: ${counts.high} high, ${counts.normal} normal, ${counts.low} low. ` +
          `The oldest, "${oldest.title}", has waited ${plural(oldest.waitingDays ?? 0, 'day')}.`;

    return {
      summary,
      data,
      cards: [{ type: CARD.WORK_QUEUE, title: 'Waiting for your decision', role: 'coordinator', items: shown, total: matching.length }],
      actions: [{ type: ACTION_TYPES.OPEN, label: 'Open pending work', to: '/pending-work' }],
    };
  },
});
