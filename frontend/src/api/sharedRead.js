import { onMutation } from './client';

/**
 * Shared reads: one in-memory store for data that several places ask for (sidebar counts, the bell's unread count,
 * useApi's optional cache).
 *   sharedRead(key, loader, { ttl, force })   one request per key at a time; a result younger than ttl is reused
 *   peekShared(key, ttl)                      what is stored right now: { value, fresh } or undefined
 *   putShared(key, value) / invalidateShared(prefix)
 *   subscribeRefresh(cb)                      cb(force) when the window gets focus again, every 60 s while the tab is
 *                                             visible, and shortly after any successful change (POST/PUT/PATCH/DELETE)
 * The store is emptied on login and logout (AuthContext), so nobody ever sees another account's numbers.
 */
const store = new Map(); // key -> { value?, at?, promise? }

let nextId = 1;
const ids = new WeakMap();
/** A stable key for a function, so two items that call the same loader share one request. */
export function loaderKey(fn) {
  if (!ids.has(fn)) ids.set(fn, nextId++);
  return `fn:${ids.get(fn)}`;
}

const hasValue = (e) => e && 'value' in e;

export function peekShared(key, ttl = Infinity) {
  const e = store.get(key);
  if (!hasValue(e)) return undefined;
  return { value: e.value, fresh: Date.now() - e.at < ttl };
}

export function putShared(key, value) {
  const e = store.get(key);
  store.set(key, { value, at: Date.now(), ...(e?.promise ? { promise: e.promise } : {}) });
}

export function sharedRead(key, loader, { ttl = 0, force = false } = {}) {
  const e = store.get(key);
  if (!force && e?.promise) return e.promise; // already on its way: share it
  if (!force && hasValue(e) && Date.now() - e.at < ttl) return Promise.resolve(e.value);
  const entry = hasValue(e) ? { value: e.value, at: e.at } : {};
  const promise = Promise.resolve()
    .then(loader)
    .then(
      (value) => {
        if (store.get(key) === entry) {
          entry.value = value;
          entry.at = Date.now();
          delete entry.promise;
        }
        return value;
      },
      (err) => {
        if (store.get(key) === entry) delete entry.promise;
        throw err;
      }
    );
  entry.promise = promise;
  store.set(key, entry);
  return promise;
}

export function invalidateShared(prefix = '') {
  for (const key of [...store.keys()]) if (key.startsWith(prefix)) store.delete(key);
}

/* ------------------------------------------------------------------ refresh signal */

const MINUTE = 60 * 1000;
const subs = new Set();
let running = false;
let timer = null;
let settle = null;
let offMutation = null;

const emit = (force) => subs.forEach((cb) => cb(force));
const visible = () => typeof document === 'undefined' || document.visibilityState === 'visible';
const onFocus = () => visible() && emit(false); // reads younger than their ttl are reused, so this is at most one request per minute
const onChange = () => {
  clearTimeout(settle);
  settle = setTimeout(() => emit(true), 800); // after a change: once, when the change (and its reload) is done
};

function start() {
  if (running || typeof window === 'undefined') return;
  running = true;
  window.addEventListener('focus', onFocus);
  document.addEventListener('visibilitychange', onFocus);
  timer = setInterval(() => visible() && emit(true), MINUTE);
  offMutation = onMutation(onChange);
}
function stop() {
  running = false;
  window.removeEventListener('focus', onFocus);
  document.removeEventListener('visibilitychange', onFocus);
  clearInterval(timer);
  clearTimeout(settle);
  offMutation?.();
}

export function subscribeRefresh(cb) {
  subs.add(cb);
  start();
  return () => {
    subs.delete(cb);
    if (!subs.size) stop();
  };
}

export const COUNT_TTL = MINUTE;
