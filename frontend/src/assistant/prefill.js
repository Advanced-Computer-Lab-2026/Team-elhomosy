/**
 * A tiny IN-MEMORY store for PREFILL actions: the assistant puts { field, value } here and opens the page; the page (later)
 * reads it with usePrefill(field) and fills its own form field. Nothing is ever submitted by the assistant. Not persisted.
 */
const store = new Map(); // field -> { value, at }
const listeners = new Set();

export function setPrefill(field, value) {
  store.set(field, { value, at: Date.now() });
  listeners.forEach((cb) => cb(field));
}

/** The value waiting for this field (or undefined). */
export const peekPrefill = (field) => store.get(field)?.value;

/** Removes the value once the page has used it. */
export function clearPrefill(field) {
  store.delete(field);
  listeners.forEach((cb) => cb(field));
}

export function subscribePrefill(cb) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** Forget everything (logout / another user). */
export const resetPrefill = () => store.clear();
