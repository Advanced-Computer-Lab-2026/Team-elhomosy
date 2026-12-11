import { ACTION_TYPES } from '../../contracts.js';
import { ApiError } from '../../../utils/ApiError.js';
import { completeSwapChecks, completeSwapRequestFor, swapTermState } from '../../../controllers/m08-templates.controller.js';
import { defineAction } from '../defineAction.js';

/**
 * accept_swap (normal students, reqs 36, 37): accepts the matching swap request the student said yes to, through the
 * Swap groups page's own logic (completeSwapRequestFor in m08-templates.controller.js): ONE transaction that marks both
 * requests Completed and exchanges the two students' groups and every slot, then notifies both. It moves the student
 * RIGHT AWAY and can't be undone from the app. payload = { requestId, fromGroup, changes }.
 */
export default defineAction({
  kind: 'accept_swap',
  roles: ['student'],
  studentTypes: ['normal'],
  describe: (payload) => ({ title: `Accept the swap with ${payload.fromGroup}`, changes: payload.changes }),
  // read-only: everything completing re-checks (the deadline, then completeSwapChecks: still Open, two-way, same courses, both processed)
  recheck: async (payload, user) => {
    const { term, open } = await swapTermState();
    if (!open) throw new ApiError(403, 'The swap deadline has passed, so swaps can no longer be completed');
    await completeSwapChecks(user, payload.requestId, term);
  },
  execute: async (payload, user) => {
    const done = await completeSwapRequestFor(user, payload.requestId);
    return {
      summary: `Done. You are now in ${done.studyGroup} (you were in ${done.previousGroup}); your weekly schedule was updated. The other student is now in ${done.previousGroup}. Both swap requests are Completed.`,
      actions: [{ type: ACTION_TYPES.OPEN, label: 'Open Weekly Schedule', to: '/my-schedule' }],
    };
  },
});
