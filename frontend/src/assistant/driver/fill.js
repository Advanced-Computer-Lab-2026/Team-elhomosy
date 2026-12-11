import { useEffect, useRef } from 'react';

/**
 * "Watch it fill it in" (phase 4): a page registers a FILLER for a fill target (backend tools/system/pages.js FILLS):
 *   useAssistFill('pref.avoidedtimeranges', data ? (items) => setDraft(...) : null);
 * A filler only puts the value into the page's OWN unsaved draft state. It NEVER saves and never calls the API (a load
 * check scans every filler). Pass null until the page's data has loaded, so its first load can't overwrite a fill.
 * Fillers live in memory only, for as long as the page is mounted.
 */

const fillers = new Map(); // target -> () => latest filler
const waiting = new Map(); // target -> Set(resolve)

export const hasFiller = (target) => fillers.has(target);

/** The page's filler for a target, waiting up to `ms` for the page to mount and load (null if it never registers). */
export function waitForFiller(target, ms = 3000) {
  if (fillers.has(target)) return Promise.resolve(fillers.get(target)());
  return new Promise((resolve) => {
    const set = waiting.get(target) ?? new Set();
    const done = (fn) => {
      clearTimeout(timer);
      set.delete(done);
      resolve(fn);
    };
    const timer = setTimeout(() => done(null), ms);
    set.add(done);
    waiting.set(target, set);
  });
}

/** Registers `get` (() => the latest filler) for a target; returns the unregister function. Used by useAssistFill. */
export function registerFiller(target, get) {
  fillers.set(target, get);
  for (const done of [...(waiting.get(target) ?? [])]) done(get());
  return () => {
    if (fillers.get(target) === get) fillers.delete(target);
  };
}

export default function useAssistFill(target, filler) {
  const latest = useRef(filler);
  latest.current = filler;
  const ready = typeof filler === 'function';
  useEffect(() => (ready ? registerFiller(target, () => latest.current) : undefined), [target, ready]);
}
