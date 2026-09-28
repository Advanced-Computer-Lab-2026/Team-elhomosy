/**
 * Wrap async controllers so thrown errors reach the error handler.
 * (Express 5 already does this, but wrapping keeps the code explicit and works on Express 4 too.)
 */
export const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
