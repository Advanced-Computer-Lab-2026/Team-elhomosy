import studentActions from './student/index.js';
import staffActions from './staff/index.js';

/** Every action the assistant can propose (student: Person A; staff: Person B). Throws at startup on a duplicate kind. */
const BY_KIND = new Map();
for (const a of [...studentActions, ...staffActions]) {
  if (!a?.kind || typeof a.execute !== 'function') throw new Error('Assistant actions: every action must come from defineAction()');
  if (BY_KIND.has(a.kind)) throw new Error(`Assistant actions: two actions are of kind "${a.kind}"`);
  BY_KIND.set(a.kind, a);
}

export const getAction = (kind) => BY_KIND.get(kind) ?? null;
export const actionKinds = () => [...BY_KIND.keys()];
