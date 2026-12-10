import { setPrefill } from './prefill';

/** Only app paths (starting with one "/") are ever followed; anything else is ignored. */
export const isAppPath = (to) => typeof to === 'string' && to.startsWith('/') && !to.startsWith('//');

/**
 * Runs an action button of a reply (backend contracts.js ACTION_TYPES), always through play (driver/playOpen.js):
 *   open     glide to the page's sidebar link, go there, then ring the optional `highlight` target; the panel stays open
 *   prefill  remember { field, value } for the page (usePrefill), then play(to); nothing is submitted
 */
export function runAction(action, play) {
  if (!action || !isAppPath(action.to)) return;
  if (action.type === 'prefill' && action.prefill && typeof action.prefill.field === 'string') {
    setPrefill(action.prefill.field, String(action.prefill.value ?? ''));
  }
  play(action.type === 'open' ? { to: action.to, highlight: action.highlight } : { to: action.to });
}
