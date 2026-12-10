/**
 * The driver's in-memory state (never stored): which pages have unsaved changes, and what the ghost layer shows.
 * Pages never touch this directly: they use useAssistDirty(dirty) and useAssistTarget(id).
 */

// ---- unsaved forms (auto-run never navigates away from one)
const dirty = new Set();
export const setDirty = (token, on) => (on ? dirty.add(token) : dirty.delete(token));
export const isDirty = () => dirty.size > 0;

// ---- the ghost layer: { cursor: { x, y, visible }, ring: { top, left, width, height } | null, playing }
let ghost = { cursor: { x: 0, y: 0, visible: false }, ring: null, playing: false };
const listeners = new Set();
export const getGhost = () => ghost;
export function setGhost(patch) {
  ghost = { ...ghost, ...patch, cursor: { ...ghost.cursor, ...(patch.cursor ?? {}) } };
  listeners.forEach((cb) => cb(ghost));
}
export function subscribeGhost(cb) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

// ---- one play at a time: a new play (or Escape / Skip) stops the current one
let currentPlay = 0;
export const nextPlay = () => ++currentPlay;
export const isCurrent = (id) => id === currentPlay;
export function stopPlay() {
  currentPlay += 1;
  setGhost({ cursor: { visible: false }, ring: null, playing: false });
}
