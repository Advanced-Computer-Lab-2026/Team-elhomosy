/** Throw this from any controller: throw new ApiError(404, 'Advisor not found'); */
export class ApiError extends Error {
  constructor(statusCode, message, details) {
    super(message);
    this.statusCode = statusCode;
    this.details = details; // optional: e.g. row-level CSV errors
  }
}
