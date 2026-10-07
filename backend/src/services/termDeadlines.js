import { Term } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';

/**
 * Module 6, reqs 16 and 17: "affected actions are blocked after their deadline".
 *
 * The term stores two deadlines. This file is the ONE place that decides whether a deadline
 * has passed, so every module blocks its actions the same way:
 *
 *   import { assertBeforeDeadline } from '../services/termDeadlines.js';
 *   await assertBeforeDeadline('advising', 'submit your scheduling preferences');   // throws 403 when closed
 *
 * Deadline names:  'advising'  -> term.advisingDeadline   (advising students: preferences, requests...)
 *                  'swap'      -> term.swapDeadline       (normal students: whole-schedule swap)
 *
 * A deadline of 15 Dec stays OPEN for the whole of 15 Dec: it closes when that day ends (UTC).
 */

export const DEADLINE_FIELDS = Object.freeze({
  advising: 'advisingDeadline',
  swap: 'swapDeadline',
});

const DAY_MS = 24 * 60 * 60 * 1000;

const fieldFor = (name) => {
  const field = DEADLINE_FIELDS[name];
  if (!field) throw new Error(`Unknown deadline "${name}". Use one of: ${Object.keys(DEADLINE_FIELDS).join(', ')}`);
  return field;
};

/** True when the deadline's whole day is over. A missing term or date never blocks anything. */
export function isDeadlinePassed(term, name, now = new Date()) {
  const date = term?.[fieldFor(name)];
  if (!date) return false;
  return now.getTime() >= new Date(date).getTime() + DAY_MS;
}

/** The current term (the one marked isCurrent), or null. */
export const findCurrentTerm = () => Term.findOne({ isCurrent: true });

/** What the frontend needs to enable or disable buttons. */
export function deadlineStatus(term, now = new Date()) {
  return {
    advisingOpen: !isDeadlinePassed(term, 'advising', now),
    swapOpen: !isDeadlinePassed(term, 'swap', now),
    advisingDeadline: term.advisingDeadline,
    swapDeadline: term.swapDeadline,
  };
}

const dayText = (date) =>
  new Date(date).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });

/**
 * Call this at the start of any action that must stop after a deadline.
 * Throws a 403 with a readable message when the deadline has passed; returns the term otherwise.
 */
export async function assertBeforeDeadline(name, actionText = 'do this', now = new Date()) {
  const term = await findCurrentTerm();
  if (!term) throw new ApiError(409, 'No current term is set. Ask an administrator to create one.');

  if (isDeadlinePassed(term, name, now)) {
    throw new ApiError(
      403,
      `The ${name} deadline (${dayText(term[fieldFor(name)])}) has passed, so you can no longer ${actionText}.`
    );
  }
  return term;
}
