import { defineTool, ACTION_TYPES, CARD } from '../../contracts.js';
import { DAYS } from '../../../constants/enums.js';
import { buildAcceptProposal, buildSwapProposal, buildWithdrawProposal, swapMatches, swapOptions } from '../../services/swapHelper.js';
// read-only page functions (Module 8); the writing ones are reached only through confirm-by-yes actions
import { availableSwapsFor, completeSwapChecks, swapRequestChecks, swapTermState } from '../../../controllers/m08-templates.controller.js';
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

// ---------------------------------------------------------------- normal_swap_withdraw_propose (req 39, confirm-by-yes)

const PAGE = { swapTermState, availableSwapsFor, completeSwapChecks };
const none = { type: 'object', properties: {}, additionalProperties: false };

const normalSwapWithdrawPropose = defineTool({
  name: 'normal_swap_withdraw_propose',
  proposal: true,
  description:
    "PROPOSES withdrawing the student's own Open swap request (req 39). Shows what happens; NOTHING is withdrawn: ask \"Should I withdraw it?\"; it is withdrawn only if the student's very next message is a clear yes (confirm_pending_action).",
  roles: ['student'],
  studentTypes: ['normal'],
  input: none,
  run: async (_input, user, ctx) => {
    const p = await buildWithdrawProposal(user, PAGE);
    if (!p) return { summary: 'You have no Open swap request, so there is nothing to withdraw.', data: { proposed: false }, actions: [findAction] };
    const pending = createPending(user, 'withdraw_swap_request', { requestId: p.requestId, changes: p.changes }, null, ctx ?? {});
    const summary = `${p.sentence} Not withdrawn yet. Say yes to withdraw it, or tell me what to change.`;
    return {
      summary: `Proposed: ${p.sentence} Not withdrawn yet.`,
      data: { proposed: true, actionId: pending.id, expiresAt: pending.expiresAt, changes: p.changes },
      cards: [{ type: CARD.CONFIRM_ACTION, actionId: pending.id, title: 'Withdraw your swap request?', summary, changes: p.changes, expiresAt: pending.expiresAt }],
      // "watch it": My Requests -> ring the request -> ring its Withdraw button (the page withdraws nothing by itself)
      steps: [
        { op: 'open', to: '/swap-groups?tab=mine' },
        { op: 'highlight', target: 'swap.myrequest' },
        { op: 'highlight', target: 'swap.withdraw' },
      ],
    };
  },
});

// ---------------------------------------------------------------- normal_swap_matches (req 36, read-only)

const normalSwapMatches = defineTool({
  name: 'normal_swap_matches',
  description:
    "The swap requests the student could accept right now (req 36): only TWO-WAY matches (the other student wants the student's group AND the student's own Open request asks for theirs), as on Swap groups · Requests for my group. Never says who the other student is: only their group, its week and the groups they asked for. Without an Open request of their own, needsOwnRequest is true.",
  roles: ['student'],
  studentTypes: ['normal'],
  input: none,
  run: async (_input, user) => {
    const m = await swapMatches(user, PAGE);
    if (!m.open) return { summary: `Swaps closed on ${m.deadlineLabel}, so no swap can be accepted.`, data: { open: false, matches: [] } };
    if (m.needsOwnRequest) {
      return {
        summary: 'You need your own Open swap request first: matches are shown only when the other student wants your group AND you asked for theirs. Send a request on Swap groups (or ask me to propose one).',
        data: { open: true, needsOwnRequest: true, matches: [] },
        actions: [findAction],
      };
    }
    return {
      summary: m.matches.length
        ? `${m.matches.length} matching request${m.matches.length === 1 ? '' : 's'}: ${m.matches.map((x) => `from ${x.week}`).join('; ')}. Accepting one moves you right away.`
        : 'No matching swap request right now.',
      data: { open: true, needsOwnRequest: false, matches: m.matches },
      actions: [openAction(user, 'swap_groups', 'Open Swap groups · Requests for my group', 'swap.tab.requests', {}, { type: ACTION_TYPES.OPEN, label: 'Open Swap groups', to: '/swap-groups?tab=requests' })],
      cards: m.matches.length
        ? [{ type: CARD.LIST, title: 'Requests you could accept', items: m.matches.map((x) => ({ label: x.group, detail: `${x.week.replace(`${x.group}: `, '')} · they asked for ${x.theirDesiredGroups.join(', ')}`, ...offerLink(user, x.group) })) }]
        : undefined,
    };
  },
});

/** A match's link: Swap Groups · Requests for my group, ringing that request. */
const offerLink = (user, group) => {
  const a = openAction(user, 'swap_groups', 'open', targetId('swap.offer', group));
  return a ? { to: a.to, ...(a.highlight && { highlight: a.highlight }) } : {};
};

// ---------------------------------------------------------------- normal_swap_accept_propose (reqs 36, 37, confirm-by-yes)

const normalSwapAcceptPropose = defineTool({
  name: 'normal_swap_accept_propose',
  proposal: true,
  description:
    "PROPOSES accepting a matching swap request (from normal_swap_matches), by the other student's group label (e.g. 7CS2). Accepting moves the student to that group RIGHT AWAY (their whole weekly schedule changes), the other student moves to the student's group, both requests become Completed, and it can't be undone from the app. NOTHING happens now: state that consequence, then ask \"Should I do it?\"; it runs only if the student's very next message is a clear yes (confirm_pending_action).",
  roles: ['student'],
  studentTypes: ['normal'],
  input: {
    type: 'object',
    properties: { group: { type: 'string', minLength: 2, maxLength: 20, description: "The other student's study group, e.g. 7CS2" } },
    required: ['group'],
    additionalProperties: false,
  },
  run: async (input, user, ctx) => {
    const p = await buildAcceptProposal(user, input.group, PAGE);
    const pending = createPending(user, 'accept_swap', { requestId: p.requestId, fromGroup: p.fromGroup, changes: p.changes }, null, ctx ?? {});
    const summary = `${p.sentence} Nothing has changed yet. Say yes to do it, or tell me what to change.`;
    const offer = targetId('swap.offer', p.fromGroup);
    return {
      summary: `Proposed: ${p.sentence} Nothing has changed yet. Ask: Should I do it?`,
      data: { proposed: true, actionId: pending.id, expiresAt: pending.expiresAt, changes: p.changes },
      cards: [{ type: CARD.CONFIRM_ACTION, actionId: pending.id, title: `Accept the swap with ${p.fromGroup}?`, summary, changes: p.changes, expiresAt: pending.expiresAt }],
      // "watch it": Requests for my group -> ring that request -> ring its accept button (the page accepts nothing by itself)
      steps: [
        { op: 'open', to: '/swap-groups?tab=requests' },
        { op: 'highlight', target: offer },
        { op: 'highlight', target: targetId('swap.accept', p.fromGroup) },
      ],
    };
  },
});

export default [normalSwapHelper, normalSwapPropose, normalSwapWithdrawPropose, normalSwapMatches, normalSwapAcceptPropose];
