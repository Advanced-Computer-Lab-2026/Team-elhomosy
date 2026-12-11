import { ACTION_TYPES } from '../../contracts.js';
import { ApiError } from '../../../utils/ApiError.js';
import { requireActiveAdvisor } from '../../../middleware/auth.js';
import { createMandatoryRemovalRequestFor, mandatoryRemovalChecks } from '../../../controllers/m10-academic.controller.js';
import { defineAction } from '../defineAction.js';

/**
 * request_mandatory_removal (Advisors, req 64): sends the mandatory-course removal request the Advisor said yes to,
 * through the removal pop-up's own logic (createMandatoryRemovalRequestFor in m10-academic.controller.js): a Pending
 * request and the Coordinators' notification (req 120). The Coordinator decides; the assistant never does.
 * payload = { studentId, body: { courseCode, reasonType, reason }, changes }.
 */

/** Still in the advising system (Module 5, req 12): the same middleware the registry uses. */
function assertActiveAdvisor(user) {
  let blocked = null;
  requireActiveAdvisor({ user }, null, (err) => {
    blocked = err ?? null;
  });
  if (blocked) throw new ApiError(403, 'Your advisor access is not active');
}

export default defineAction({
  kind: 'request_mandatory_removal',
  roles: ['advisor'],
  describe: (payload) => ({ title: `Request removal of ${payload.body.courseCode}`, changes: payload.changes }),
  // read-only: still an active advisor, then every rule of the pop-up's POST again (own student, valid case, still a
  // candidate, no approved / pending request, the case still holds, a current term)
  recheck: async (payload, user) => {
    assertActiveAdvisor(user);
    await mandatoryRemovalChecks(user, payload.studentId, payload.body);
  },
  execute: async (payload, user) => {
    const request = await createMandatoryRemovalRequestFor(user, payload.studentId, payload.body);
    return {
      summary: `Sent. The removal request for ${request.courseCode} is Pending: the Coordinators were notified and decide. Until then the course stays mandatory and stays in the draft.`,
      actions: [{ type: ACTION_TYPES.OPEN, label: 'Open the removal request', to: `/removal-requests/${request._id}` }],
    };
  },
});
