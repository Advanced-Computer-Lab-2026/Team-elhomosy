import { getExtraHoursRequest, getExtraHoursOptions } from '../../../../controllers/m08-extra-hours.controller.js';
import { getStudentPreferences } from '../../../../controllers/m08-templates.controller.js';
import { getAdvisingEligibility, getMandatoryCandidates } from '../../../../controllers/m10-academic.controller.js';
import { getAdvisingSchedule } from '../../../../controllers/m09-advising-schedules.controller.js';

/**
 * Hey Slotify staff tools (Person B): run an EXISTING read-only page handler (a GET controller from another module)
 * and get back the JSON it would have sent to the browser.
 *
 * Why: the pages already apply the rules and permissions (for example the live checks of an extra-hours request).
 * Calling the same handler means the assistant can never disagree with the page, and no other module's file changes.
 *
 * ONLY the read-only GET handlers in READ_ONLY_HANDLERS may run; anything else is refused. Each was checked: it and the
 * helpers it calls only read (no save / create / update / delete, no workflow sync, no notification).
 *
 * IMPORTANT: this calls the handler DIRECTLY, so it SKIPS the route's middleware (protect, authorize, requireActiveAdvisor).
 * The assistant registry checks the role and the active advisor, so a tool's `roles` must stay WITHIN the route's
 * authorize for that handler:
 *   getExtraHoursRequest    GET /api/templates/extra-hours/:id                 advisor, coordinator (+ active advisor)
 *   getExtraHoursOptions    GET /api/templates/extra-hours/options/:studentId  advisor (+ active)
 *   getStudentPreferences   GET /api/templates/preferences/:studentId          advisor, coordinator, admin (+ active)
 *   getAdvisingEligibility  GET /api/academic/:studentId/eligibility           advisor, coordinator, admin (+ active)
 *   getMandatoryCandidates  GET /api/academic/:studentId/mandatory-candidates  advisor, coordinator (+ active)
 *   getAdvisingSchedule     GET /api/schedules/advising-schedules/:id          advisor, coordinator (+ active)
 *
 *   const body = await callHandler(getExtraHoursRequest, { params: { id }, user });
 * Resolves with the response body; rejects with the handler's error (an ApiError keeps its status and message).
 */
const TIMEOUT_MS = 15000;

export const READ_ONLY_HANDLERS = new Set([
  getExtraHoursRequest,
  getExtraHoursOptions,
  getStudentPreferences,
  getAdvisingEligibility,
  getMandatoryCandidates,
  getAdvisingSchedule,
]);

export function callHandler(handler, { params = {}, query = {}, user }) {
  if (!READ_ONLY_HANDLERS.has(handler)) {
    return Promise.reject(new Error('callHandler only runs the read-only page handlers it lists'));
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('The page handler did not answer in time')), TIMEOUT_MS);
    const done = (fn) => (value) => {
      clearTimeout(timer);
      fn(value);
    };
    const req = { method: 'GET', params, query, body: {}, user, headers: {}, cookies: {} };
    const res = {
      statusCode: 200,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json: done(resolve),
      send: done(resolve),
    };
    // asyncHandler passes any thrown error to next(err)
    Promise.resolve(handler(req, res, done((err) => (err ? reject(err) : resolve(undefined))))).catch(done(reject));
  });
}
