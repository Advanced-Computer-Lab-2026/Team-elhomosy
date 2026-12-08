/**
 * Hey Slotify staff tools (Person B): run an EXISTING read-only page handler (a GET controller from another module)
 * and get back the JSON it would have sent to the browser.
 *
 * Why: the pages already apply the rules and permissions (for example the live checks of an extra-hours request).
 * Calling the same handler means the assistant can never disagree with the page, and no other module's file changes.
 * Only ever pass handlers of GET routes: they read, they never change data.
 *
 *   const body = await callHandler(getExtraHoursRequest, { params: { id }, user });
 * Resolves with the response body; rejects with the handler's error (an ApiError keeps its status and message).
 */
const TIMEOUT_MS = 15000;

export function callHandler(handler, { params = {}, query = {}, user }) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('The page handler did not answer in time')), TIMEOUT_MS);
    const done = (fn) => (value) => {
      clearTimeout(timer);
      fn(value);
    };
    const req = { params, query, body: {}, user, headers: {}, cookies: {} };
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
