import { setPrefill } from './prefill';

/** Only app paths (starting with one "/") are ever followed; anything else is ignored. */
export const isAppPath = (to) => typeof to === 'string' && to.startsWith('/') && !to.startsWith('//');

/**
 * Runs an action button of a reply (backend contracts.js ACTION_TYPES):
 *   open     navigate(to); the panel stays open
 *   prefill  remember { field, value } for the page (usePrefill), then navigate(to); nothing is submitted
 */
export function runAction(action, navigate) {
  if (!action || !isAppPath(action.to)) return;
  if (action.type === 'prefill' && action.prefill && typeof action.prefill.field === 'string') {
    setPrefill(action.prefill.field, String(action.prefill.value ?? ''));
  }
  navigate(action.to);
}
