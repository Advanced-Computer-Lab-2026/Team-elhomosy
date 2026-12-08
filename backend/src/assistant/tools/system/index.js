import { defineTool, ACTION_TYPES } from '../../contracts.js';
import { cancelPending, confirmPending } from '../../actions/store.js';

/**
 * Confirm-by-yes (Person A). confirm_pending_action is the ONLY tool that can make a change happen, and it does nothing
 * itself: it hands the id to actions/store.js confirmPending, which runs every check (owner, not expired / used /
 * cancelled, the user's VERY NEXT message, a clear yes, role) and then the action's recheck and execute.
 */

const ALL_ROLES = ['student', 'advisor', 'coordinator', 'admin'];
const idInput = {
  type: 'object',
  properties: { actionId: { type: 'string', minLength: 10, maxLength: 64, description: 'The actionId from the proposal card' } },
  required: ['actionId'],
  additionalProperties: false,
};

const confirmPendingAction = defineTool({
  name: 'confirm_pending_action',
  description:
    "Runs a change the user just said a clear yes to. Call it ONLY when the user's latest message is a short clear yes to the proposal shown in your previous answer. The server checks everything again and refuses otherwise.",
  roles: ALL_ROLES,
  input: idInput,
  run: async (input, user, ctx) => {
    const r = await confirmPending(input.actionId, user, ctx ?? {});
    if (!r.ok) {
      return {
        summary: `Nothing was changed: ${r.reason} Ask "Just to be sure, should I save this? Say yes." after showing a new proposal, or make a new proposal.`,
        data: { confirmed: false, status: r.status, reason: r.reason },
      };
    }
    return {
      summary: r.result.summary,
      data: { confirmed: true },
      actions: (r.result.actions ?? []).filter((a) => a.type === ACTION_TYPES.OPEN),
      ...(r.result.cards && { cards: r.result.cards }),
    };
  },
});

const cancelPendingAction = defineTool({
  name: 'cancel_pending_action',
  description: 'Cancels the proposal shown in your previous answer when the user says no or cancel. Nothing is changed.',
  roles: ALL_ROLES,
  input: idInput,
  run: async (input, user) => {
    const r = cancelPending(input.actionId, user);
    return { summary: r.ok ? 'Cancelled. Nothing was changed.' : `Nothing to cancel: ${r.reason}`, data: { cancelled: r.ok } };
  },
});

export default [confirmPendingAction, cancelPendingAction];
