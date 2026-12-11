import { ACTION_TYPES } from '../../contracts.js';
import { SwapRequest, SWAP_STATUSES } from '../../../models/index.js';
import { ApiError } from '../../../utils/ApiError.js';
import { swapTermState, withdrawSwapRequestFor } from '../../../controllers/m08-templates.controller.js';
import { deadlineView } from '../../services/studentContext.js';
import { defineAction } from '../defineAction.js';

/**
 * withdraw_swap_request (normal students, req 39): withdraws the student's OWN Open swap request they said yes to,
 * through the Swap groups page's own logic (withdrawSwapRequestFor in m08-templates.controller.js: the conditional
 * update and the workflow "Swap Withdrawn"). payload = { requestId, changes }.
 */
export default defineAction({
  kind: 'withdraw_swap_request',
  roles: ['student'],
  studentTypes: ['normal'],
  describe: (payload) => ({ title: 'Withdraw your swap request', changes: payload.changes }),
  // read-only, the page's rules: before the deadline (after it the page has expired the request), still the student's own, still Open
  recheck: async (payload, user) => {
    const { term, open } = await swapTermState();
    if (!open) throw new ApiError(409, "The swap deadline has passed, so your request has expired and can't be withdrawn");
    const request = await SwapRequest.findOne({ _id: payload.requestId, student: user._id, term: term._id }).select('status').lean();
    if (!request) throw new ApiError(404, 'Swap request not found');
    if (request.status !== SWAP_STATUSES.OPEN) throw new ApiError(409, `This request is ${request.status.toLowerCase()}, so it can't be withdrawn`);
  },
  execute: async (payload, user) => {
    const updated = await withdrawSwapRequestFor(user, payload.requestId);
    const { term } = await swapTermState();
    return {
      summary: `Withdrawn. Your request to move from ${updated.currentGroup.studyGroup} to ${updated.desiredGroups.map((g) => g.studyGroup).join(', ')} is Withdrawn; your group stays the same. You can send a new one until ${deadlineView(term, 'swap').label}.`,
      actions: [{ type: ACTION_TYPES.OPEN, label: 'Open Swap groups', to: '/swap-groups?tab=find' }],
    };
  },
});
