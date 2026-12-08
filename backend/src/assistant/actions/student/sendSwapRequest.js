import { ACTION_TYPES } from '../../contracts.js';
import { createSwapRequestFor, swapRequestChecks } from '../../../controllers/m08-templates.controller.js';
import { defineAction } from '../defineAction.js';

/**
 * send_swap_request (normal students, reqs 34, 35): sends the swap request the student said yes to, through the Swap
 * groups page's own logic (createSwapRequestFor in m08-templates.controller.js): an Open request, workflow
 * "Swap Request Open", and the page's own "Swap request sent" notification to the student. payload = { templateIds,
 * changes }.
 */
export default defineAction({
  kind: 'send_swap_request',
  roles: ['student'],
  studentTypes: ['normal'],
  describe: (payload) => ({ title: 'Send a swap request', changes: payload.changes }),
  // the same checks as the proposal and the page: deadline, has a processed group, no Open request, every group eligible
  recheck: async (payload, user) => {
    await swapRequestChecks(user, payload.templateIds);
  },
  execute: async (payload, user) => {
    const created = await createSwapRequestFor(user, payload.templateIds);
    return {
      summary: `Sent. Your swap request from ${created.currentGroup.studyGroup} to ${created.desiredGroups.map((g) => g.studyGroup).join(', ')} is Open. Your group changes only if a student in one of those groups accepts it. You can withdraw it on Swap groups until it's accepted.`,
      actions: [{ type: ACTION_TYPES.OPEN, label: 'Open Swap groups', to: '/swap-groups' }],
    };
  },
});
