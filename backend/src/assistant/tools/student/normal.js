import { defineTool, ACTION_TYPES, CARD } from '../../contracts.js';
import { DAYS } from '../../../constants/enums.js';
import { swapOptions } from '../../services/swapHelper.js';

/** Normal students' tools (Person A). Read-only: the student sends any swap request on Swap groups (reqs 34, 35). */

const findAction = { type: ACTION_TYPES.OPEN, label: 'Open Swap groups · Find a group', to: '/swap-groups?tab=find' };
const slotRange = { type: 'integer', minimum: 1, maximum: 5 };
const shapeText = (g) => `${g.studyGroup}: ${g.daysOff.length ? `${g.daysOff.join(', ')} off` : 'no day off'}, slots ${g.firstSlot ?? '-'}–${g.lastSlot ?? '-'}, ${g.teachingDays} days`;

const normalSwapHelper = defineTool({
  name: 'normal_swap_helper',
  description:
    "For a normal student: the study groups they could swap to (same term, exactly the same courses, req 34), filtered by wantDayOff (no class that day), startAfter = N (the first class of every day at slot N or later), endBefore = N (the last class of every day at slot N or earlier) and fewestDays. Shows days off and first / last slot. It only shows groups; the student sends the request on Swap groups.",
  roles: ['student'],
  studentTypes: ['normal'],
  input: {
    type: 'object',
    properties: { wantDayOff: { type: 'string', enum: DAYS }, startAfter: slotRange, endBefore: slotRange, fewestDays: { type: 'boolean' } },
    additionalProperties: false,
  },
  run: async (input, user) => {
    const r = await swapOptions(user, input);
    if (r.blocked === 'no_group' || r.blocked === 'no_term') return { summary: r.message, data: { blocked: r.blocked, groups: [] } };
    const found = r.groups.length
      ? `${r.groups.length} of ${r.total} group${r.total === 1 ? '' : 's'} match: ${r.groups.slice(0, 5).map(shapeText).join('; ')}.`
      : `None of the ${r.total} group${r.total === 1 ? '' : 's'} you could swap to match${r.total ? '' : ' (no other group has exactly your courses)'}.`;
    return {
      summary: `${r.message ? `${r.message} ` : ''}Your group ${shapeText(r.current)}. ${found}`,
      data: { blocked: r.blocked, current: r.current, groups: r.groups, total: r.total, swapDeadline: r.swapDeadline, filters: input },
      actions: [findAction],
      cards: r.groups.length
        ? [{ type: CARD.LIST, title: 'Groups you could swap to', total: r.groups.length, items: r.groups.map((g) => ({ label: g.studyGroup, detail: shapeText(g).replace(`${g.studyGroup}: `, '') })) }]
        : undefined,
    };
  },
});

export default [normalSwapHelper];
