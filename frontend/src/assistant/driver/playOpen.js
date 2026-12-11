import { isCurrent, nextPlay, setGhost } from './registry';

/**
 * "Take me there and show me". playOpen({ to, highlight }, { navigate, location })
 *   1. not on `to` yet: the ghost cursor glides to the sidebar entry ([data-assist="nav.<path>"], else the sidebar's own
 *      link to that path), then navigate(to)
 *   2. waits up to 3s for [data-assist="<highlight>"]; scrolls it into view; the cursor glides to it; a glow ring for ~2.5s
 *   A missing element = nothing more happens (the page is open, quietly). Reduced motion: no glide, ring only.
 *   One play at a time: a new play, Escape or Skip stops the current one (registry.stopPlay).
 */

export const WAIT_MS = 3000;
export const RING_MS = 2500;
const GLIDE_MS = 600;
export const TARGET_ID = /^[a-z0-9.-]{1,80}$/; // the backend's highlight rule (contracts.js)
const NAV_ID = /^nav\.\/[a-z0-9/._-]*$/;

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const attr = (v) => (window.CSS?.escape ? window.CSS.escape(v) : String(v).replace(/"/g, '\\"'));

/** The element a target id points at, or null (only well-formed ids are looked up). */
export function findTarget(id) {
  if (!TARGET_ID.test(id) && !NAV_ID.test(id)) return null;
  return document.querySelector(`[data-assist="${attr(id)}"]`);
}

/** Waits up to `ms` for a target to appear (pages render after navigating). */
export function waitForTarget(id, ms = WAIT_MS) {
  return new Promise((resolve) => {
    const found = findTarget(id);
    if (found) return resolve(found);
    const obs = new MutationObserver(() => {
      const el = findTarget(id);
      if (el) {
        obs.disconnect();
        clearTimeout(timer);
        resolve(el);
      }
    });
    obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-assist'] });
    const timer = setTimeout(() => {
      obs.disconnect();
      resolve(null);
    }, ms);
  });
}

const centre = (el) => {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
};

/** Where the cursor starts: the left edge of the panel (or the middle of the screen). */
function startPoint() {
  const panel = document.querySelector('.hs-panel');
  if (panel) {
    const r = panel.getBoundingClientRect();
    return { x: Math.max(16, r.left - 24), y: r.top + r.height / 2 };
  }
  return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
}

async function glideTo(el, reduce) {
  if (reduce) return;
  setGhost({ cursor: { ...centre(el), visible: true } });
  await pause(GLIDE_MS);
}

/** The sidebar entry for a path: a nav target if the sidebar has one, else its own link (read-only lookup). */
function navEntry(path) {
  return findTarget(`nav.${path}`) ?? document.querySelector(`.ot-sidebar a[href="${attr(path)}"]`);
}

export const isOpenTarget = (to) => typeof to === 'string' && to.startsWith('/') && !to.startsWith('//');
export { reducedMotion, glideTo };

/** Scroll to a target, glide to it and ring it for RING_MS (inside play `id`). False when it never showed or the play stopped. */
export async function ringTarget(id, highlight, reduce, ms = RING_MS) {
  if (!highlight || !TARGET_ID.test(highlight)) return false;
  const el = await waitForTarget(highlight);
  if (!el || !isCurrent(id)) return false;
  el.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
  await pause(reduce ? 50 : 350);
  if (!isCurrent(id)) return false;
  await glideTo(el, reduce);
  // the ring follows the element while it shows (the page may still move)
  const until = Date.now() + ms;
  while (Date.now() < until && isCurrent(id)) {
    const r = el.getBoundingClientRect();
    setGhost({ ring: { top: r.top, left: r.left, width: r.width, height: r.height } });
    await pause(100);
  }
  setGhost({ ring: null });
  return isCurrent(id);
}

/** The open step inside play `id`: glide to the sidebar entry, navigate, then ring the optional highlight. */
export async function openStep(id, { to, highlight }, { navigate, location }, reduce) {
  const here = `${location?.pathname ?? window.location.pathname}${location?.search ?? window.location.search}`;
  if (here !== to) {
    const nav = navEntry(to.split(/[?#]/)[0]);
    if (nav && !reduce) await glideTo(nav, reduce);
    if (!isCurrent(id)) return false;
    navigate(to);
  }
  if (highlight) return ringTarget(id, highlight, reduce);
  return isCurrent(id);
}

export async function playOpen({ to, highlight } = {}, { navigate, location } = {}) {
  if (!isOpenTarget(to)) return;
  const id = nextPlay();
  const reduce = reducedMotion();
  setGhost({ playing: true, ring: null, cursor: { ...startPoint(), visible: !reduce } });
  try {
    await openStep(id, { to, highlight }, { navigate, location }, reduce);
  } finally {
    if (isCurrent(id)) setGhost({ playing: false, ring: null, cursor: { visible: false } });
  }
}

export { startPoint };
