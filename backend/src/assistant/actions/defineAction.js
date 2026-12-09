import { ROLE_VALUES, STUDENT_TYPE_VALUES } from '../../constants/enums.js';

/**
 * A change the assistant may PROPOSE and run only after the user's clear yes (confirm-by-yes). Person A owns this file;
 * Person B adds staff actions in actions/staff/ with the same shape.
 *
 *   defineAction({
 *     kind: 'save_preferences',            snake_case, unique
 *     roles: ['student'], studentTypes?: ['advising'],
 *     describe: (payload) => ({ title, changes: [{ label, before, after }] }),   the confirm card (no button)
 *     recheck: async (payload, user, pending) => {},   throws an ApiError when the action must not run any more
 *     execute: async (payload, user) => ({ summary, cards?, actions? }),        the ONLY place that writes
 *   })
 */
export function defineAction(spec) {
  const where = `Assistant action "${spec?.kind ?? '?'}"`;
  if (!spec || typeof spec !== 'object') throw new Error('defineAction needs an object');
  const { kind, roles, studentTypes, describe, recheck, execute } = spec;
  if (typeof kind !== 'string' || !/^[a-z][a-z0-9]*(_[a-z0-9]+)+$/.test(kind)) throw new Error(`${where}: kind must be snake_case`);
  if (!Array.isArray(roles) || !roles.length || roles.some((r) => !ROLE_VALUES.includes(r))) throw new Error(`${where}: roles must be a subset of ${ROLE_VALUES.join(', ')}`);
  if (studentTypes !== undefined && (!roles.includes('student') || !Array.isArray(studentTypes) || studentTypes.some((t) => !STUDENT_TYPE_VALUES.includes(t)))) {
    throw new Error(`${where}: studentTypes must be a subset of ${STUDENT_TYPE_VALUES.join(', ')} on a student action`);
  }
  for (const [name, fn] of Object.entries({ describe, recheck, execute })) if (typeof fn !== 'function') throw new Error(`${where}: ${name} must be a function`);
  return Object.freeze({ kind, roles: [...roles], studentTypes: studentTypes ? [...studentTypes] : undefined, describe, recheck, execute });
}
