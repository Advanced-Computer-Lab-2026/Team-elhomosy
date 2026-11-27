import { isProd } from '../config/env.js';

export function notFound(req, res) {
  res.status(404).json({ message: `Route not found: ${req.method} ${req.originalUrl}` });
}

/**
 * Every error ends up here and is returned as { message, details? }.
 * The frontend can always show `error.response.data.message`.
 */
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, _req, res, _next) {
  let status = err.statusCode || 500;
  let message = err.message || 'Something went wrong';
  let details = err.details;

  if (err.name === 'ValidationError') {
    status = 400;
    details = Object.fromEntries(Object.entries(err.errors).map(([k, v]) => [k, v.message]));
    message = Object.values(details)[0] || 'Invalid data';
  } else if (err.name === 'CastError') {
    status = 400;
    message = `Invalid ${err.path}: ${err.value}`;
  } else if (err.code === 11000) {
    status = 409;
    const field = Object.keys(err.keyValue || {})[0];
    message = `${field} "${err.keyValue?.[field]}" already exists`;
    // { code: message }, like a ValidationError, so a form can show it under that field
    if (field && !details) details = { [field]: message };
  }

  if (status >= 500) console.error(err);
  res.status(status).json({ message, ...(details && { details }), ...(!isProd && status >= 500 && { stack: err.stack }) });
}
