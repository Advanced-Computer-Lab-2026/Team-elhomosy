import { defineTool, ACTION_TYPES, CARD } from '../../contracts.js';
import { DAYS } from '../../../constants/enums.js';
import { buildSwapProposal, swapOptions } from '../../services/swapHelper.js';
import { swapRequestChecks } from '../../../controllers/m08-templates.controller.js';
import { createPending } from '../../actions/store.js';
import { openAction, targetId } from '../system/pages.js';

/** Normal students' tools (Person A). Read-only: the student sends any swap request on Swap groups (reqs 34, 35). */

const findAction = { type: ACTION_TYPES.OPEN, label: 'Open Swap groups · Find a group', to: '/swap-groups?tab=find' };
const slotRange = { type: 'integer', minimum: 1, maximum: 5 };
/** A group's link: Swap Groups · Find a Group, ringing that group's card. */
const groupLink = (user, studyGroup) => {
  const a = openAction(user, 'swap_groups', 'open', targetId('swap.group', studyGroup));
  return a ? { to: a.to, ...(a.highlight && { highlight: a.highlight }) } : {};
};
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
      // the best matching group's card on Swap Groups · Find a Group (swap.group.<label>); each listed group links to its own
      actions: [r.groups.length ? openAction(user, 'swap_groups', findAction.label, targetId('swap.group', r.groups[0].studyGroup), {}, findAction) : findAction],
      cards: r.groups.length
        ? [{ type: CARD.LIST, title: 'Groups you could swap to', total: r.groups.length, items: r.groups.map((g) => ({ label: g.studyGroup, detail: shapeText(g).replace(`${g.studyGroup}: `, ''), ...groupLink(user, g.studyGroup) })) }]
        : undefined,
    };
  },
});

// ---------------------------------------------------------------- normal_swap_propose (reqs 34, 35, confirm-by-yes)

const normalSwapPropose = defineTool({
  name: 'normal_swap_propose',
  proposal: true,
  description:
    "PROPOSES a swap request to the study groups the student picked (group numbers, e.g. 2 for 7CS2). Checks the Swap groups page's own rules (each group has exactly their courses, no Open request, swap deadline open, they have a processed group) and returns the proposal with what happens next. NOTHING is sent: ask \"Should I send this?\"; it is sent only if the student's very next message is a clear yes (confirm_pending_action).",
  roles: ['student'],
  studentTypes: ['normal'],
  input: {
    type: 'object',
    properties: { groups: { type: 'array', minItems: 1, maxItems: 5, items: { type: 'integer', minimum: 1, maximum: 50 } } },
    required: ['groups'],
    additionalProperties: false,
  },
  run: async (input, user, ctx) => {
    const groups = [...new Set(input.groups)];
    const p = await buildSwapProposal(user, groups, swapRequestChecks);
    const pending = createPending(user, 'send_swap_request', { templateIds: p.templateIds, changes: p.changes }, null, ctx ?? {});
    const summary = 'Not sent yet. Say yes to send it, or tell me what to change.';
    return {
      summary: `Proposed swap request from ${p.current.studyGroup} to ${p.desired.map((g) => g.studyGroup).join(', ')}. ${p.changes[2].after} ${summary}`,
      data: { proposed: true, actionId: pending.id, expiresAt: pending.expiresAt, changes: p.changes },
      cards: [{ type: CARD.CONFIRM_ACTION, actionId: pending.id, title: 'Send this swap request?', summary, changes: p.changes, expiresAt: pending.expiresAt }],
      // "watch it fill it in" (phase 4b): ring each desired group on Find a Group, tick them in the page's OWN selection
      // (nothing is sent from the page), then ring the send bar. Sent only by confirm-by-yes (the send_swap_request action).
      steps: [
        { op: 'open', to: '/swap-groups?tab=find' },
        ...p.desired.map((g) => ({ op: 'highlight', target: targetId('swap.group', g.studyGroup) })),
        { op: 'fill', target: 'swap.desired', value: p.desired.map((g) => g.studyGroup) },
        { op: 'highlight', target: 'swap.send' },
      ],
    };
  },
});

export default [normalSwapHelper, normalSwapPropose];
