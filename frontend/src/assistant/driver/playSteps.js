import { isCurrent, nextPlay, setGhost } from './registry';
import { findTarget, glideTo, isOpenTarget, openStep, reducedMotion, ringTarget, startPoint } from './playOpen';
import { waitForFiller } from './fill';

/**
 * "Watch it fill it in" (phase 4): plays a proposal's steps in order, as ONE play (a new play, Escape or Skip stops it
 * between any two steps):
 *   open       playOpen's step: glide to the sidebar entry, navigate, ring the optional highlight
 *   highlight  glide to the target and ring it
 *   fill       glide to the target when it is on the page, then the page's own filler (useAssistFill) writes the value
 *              into its unsaved draft; a page that never registers the filler (3s) ends the play quietly
 * Reduced motion: no glides, rings only. Returns 'done' | 'stopped' | 'no_filler'.
 */
export const FILL_MS = 400;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

export async function playSteps(steps, { navigate, location } = {}) {
  if (!Array.isArray(steps) || !steps.length) return 'done';
  const id = nextPlay();
  const reduce = reducedMotion();
  setGhost({ playing: true, ring: null, cursor: { ...startPoint(), visible: !reduce } });
  try {
    for (const step of steps) {
      if (!isCurrent(id)) return 'stopped';
      if (step.op === 'open') {
        if (!isOpenTarget(step.to)) continue;
        await openStep(id, step, { navigate, location }, reduce);
      } else if (step.op === 'highlight') {
        await ringTarget(id, step.target, reduce, 1200);
      } else if (step.op === 'fill') {
        const el = findTarget(step.target);
        if (el) await glideTo(el, reduce);
        if (!isCurrent(id)) return 'stopped';
        const filler = await waitForFiller(step.target);
        if (!isCurrent(id)) return 'stopped';
        if (!filler) return 'no_filler';
        filler(step.value);
        await pause(reduce ? 50 : FILL_MS);
      }
    }
    return isCurrent(id) ? 'done' : 'stopped';
  } finally {
    if (isCurrent(id)) setGhost({ playing: false, ring: null, cursor: { visible: false } });
  }
}
