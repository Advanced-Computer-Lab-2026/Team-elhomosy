import { defineTool, CARD, ACTION_TYPES } from '../../../contracts.js';
import { ApiError } from '../../../../utils/ApiError.js';
import { ROLES } from '../../../../constants/enums.js';
import { advisorQueue, ADVISOR_TYPES } from '../../../services/workQueue/advisor.js';

/**
 * Hey Slotify staff tool (Person B): the Advisor's work queue for THEIR OWN advising students, for questions like
 * "What do I need to do today?", "Who still needs groups?", "Who am I waiting on?".
 * Same groups as the Advising Scheduling page (its sidebar bubble = the to-do total). READ-ONLY.
 * Advisors removed from the advising system are blocked by the registry before this runs.
 */

const PRIORITIES = ['high', 'normal', 'low'];
const TYPE_WORDS = {
  choose_courses: 'choose courses',
  assign_groups: 'assign groups',
  mark_ready: 'review and mark ready',
  process: 'process the schedule',
  slot_change: 'review a slot change request',
};
const DEFAULT_LIMIT = 10;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export default defineTool({
  name: 'advisor_work_queue',
  description:
    "The Advisor's to-do list for their own advising students this term, most urgent first: students whose courses must be " +
    'chosen, groups assigned, schedules reviewed and marked ready or processed, and slot change requests to review. ' +
    'Also lists the students waiting on someone else (the student or the Coordinator) and those already processed. ' +
    'Use it for "what do I need to do", "what should I do first", "who still needs groups", "which students have not started", ' +
    '"who am I waiting on" or "how many of my schedules are done". Set type or priority only when the question asks for one kind.',
  roles: [ROLES.ADVISOR],
  input: {
    type: 'object',
    properties: {
      type: { type: 'string', enum: ADVISOR_TYPES, description: 'Only this kind of to-do' },
      priority: { type: 'string', enum: PRIORITIES, description: 'Only to-dos of this urgency' },
      limit: { type: 'integer', minimum: 1, maximum: 25, description: 'How many to-dos to list (default 10)' },
    },
    additionalProperties: false,
  },

  async run(input, user) {
    if (user?.role !== ROLES.ADVISOR) throw new ApiError(403, "This is an Advisor's work queue"); // the registry checks too
    const { type, priority, limit = DEFAULT_LIMIT } = input;

    const queue = await advisorQueue({ advisorId: user._id, limit: Number.MAX_SAFE_INTEGER });
    const matching = queue.items.filter((i) => (!type || i.type === type) && (!priority || i.priority === priority));
    const shown = matching.slice(0, limit);

    const byType = Object.fromEntries(ADVISOR_TYPES.map((t) => [t, queue.items.filter((i) => i.type === t).length]));
    const waitingOn = {
      student: queue.waiting.filter((w) => w.waitingOn === 'student').length,
      coordinator: queue.waiting.filter((w) => w.waitingOn === 'coordinator').length,
      processed: queue.waiting.filter((w) => w.waitingOn === null).length,
    };
    const { counts } = queue;
    const oldest = matching.reduce((a, b) => ((b.waitingDays ?? 0) > (a?.waitingDays ?? -1) ? b : a), null);

    // The facts the model answers from. Every number it says must come from here.
    const data = {
      students: queue.students, // all of this advisor's active advising students
      counts, // the to-dos: { high, normal, low, total } (total = the Advising Scheduling bubble)
      byType,
      waitingOn,
      filter: { type: type ?? null, priority: priority ?? null },
      matching: matching.length,
      oldest: oldest ? { title: oldest.title, waitingDays: oldest.waitingDays } : null,
      items: shown.map(({ type: t, title, detail, waitingDays, dueDate, priority: p, reason }) => ({ type: t, title, detail, waitingDays, dueDate, priority: p, reason })),
      waiting: queue.waiting.map((w) => ({ name: w.student.name, studentId: w.student.studentId, waitingOn: w.waitingOn ?? 'nobody (processed)', detail: w.detail })),
    };

    const scope = [priority && `${priority} priority`, type && TYPE_WORDS[type]].filter(Boolean).join(', ');
    const scopeText = scope ? ` (${scope})` : '';
    let summary =
      matching.length === 0
        ? `You have no to-dos${scopeText} for your ${plural(queue.students, 'advising student')}.`
        : `You have ${plural(matching.length, 'to-do')}${scopeText} for your ${plural(queue.students, 'advising student')}. ` +
          `All to-dos: ${counts.high} high, ${counts.normal} normal, ${counts.low} low. ` +
          `The oldest, "${oldest.title}", has waited ${plural(oldest.waitingDays ?? 0, 'day')}.`;
    summary += ` Waiting on others: ${waitingOn.student} on the student, ${waitingOn.coordinator} on the Coordinator; ${waitingOn.processed} processed.`;

    const cards = [{ type: CARD.WORK_QUEUE, title: 'Your to-dos', role: 'advisor', items: shown, total: matching.length }];
    if (queue.waiting.length) {
      cards.push({
        type: CARD.LIST,
        title: 'Waiting on others',
        items: queue.waiting.map((w) => ({ label: w.student.name, detail: w.detail, to: `/advising-students/${w.student._id}`, status: w.waitingOn ?? 'processed' })),
        total: queue.waiting.length,
      });
    }

    return {
      summary,
      data,
      cards,
      actions: [{ type: ACTION_TYPES.OPEN, label: 'Open advising scheduling', to: '/advising-scheduling' }],
    };
  },
});
