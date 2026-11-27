import { useCallback, useEffect, useRef, useState } from 'react';
import { errorMessage } from '../api/client';
import { peekShared, putShared } from '../api/sharedRead';

/**
 * Loads what a page's first view needs.
 *
 *   const q = useApi((signal) => parallel({ list: () => api.get('/x', { signal }).then((r) => r.data),
 *                                          options: () => api.get('/y', { signal }).then((r) => r.data) }),
 *                    [queryString]);
 *   <PageState request={q} skeleton={<SkeletonTable />}>{(data) => <Table rows={data.list.items} />}</PageState>
 *
 * Returns { data, ready, loading, refreshing, error, retry }:
 *   ready       the first answer has arrived (data may legitimately be null)
 *   loading     show the skeleton: nothing to show yet AND it took longer than `delay` (200 ms), so a quick load never flashes
 *   refreshing  new params (filter, search, page) or a retry while the old data is still on screen: dim it, don't replace it
 *   error       a readable message, or ''
 * Changing `deps` starts a new request, aborts the old one and ignores its late answer. The old data stays until the
 * new answer arrives. Calls that don't depend on each other go in `parallel()` so the page waits for the slowest, not the sum.
 * Options: cache (a key: reuse an answer younger than `ttl` and show an older one while it refreshes), ttl (30 s),
 * delay (200 ms), enabled (false while something the request needs is not known yet, e.g. the table's page size).
 */
export default function useApi(fetcher, deps = [], { cache, ttl = 30000, delay = 200, enabled = true } = {}) {
  const [state, setState] = useState({ ready: false, data: undefined, error: '', pending: true });
  const [slow, setSlow] = useState(false);
  const [round, setRound] = useState(0);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const forced = useRef(false);
  const key = JSON.stringify(deps);

  useEffect(() => {
    if (!enabled) return undefined;
    const ck = cache ? `api:${cache}:${key}` : null;
    const hit = ck ? peekShared(ck, ttl) : undefined;
    const force = forced.current;
    forced.current = false;
    if (hit?.fresh && !force) {
      setState({ ready: true, data: hit.value, error: '', pending: false });
      return undefined;
    }
    const controller = new AbortController();
    let alive = true;
    setState((s) => (hit ? { ready: true, data: hit.value, error: '', pending: true } : { ...s, error: '', pending: true }));
    Promise.resolve()
      .then(() => fetcherRef.current(controller.signal))
      .then((data) => {
        if (!alive) return;
        if (ck) putShared(ck, data);
        setState({ ready: true, data, error: '', pending: false });
      })
      .catch((err) => {
        if (!alive || err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError') return;
        setState((s) => ({ ...s, error: errorMessage(err), pending: false }));
      });
    return () => {
      alive = false;
      controller.abort();
    };
  }, [key, enabled, round, cache, ttl]);

  // the skeleton only appears when there is nothing to show and the wait is longer than `delay`
  const waiting = !state.ready && (state.pending || !enabled) && !state.error;
  useEffect(() => {
    if (!waiting) {
      setSlow(false);
      return undefined;
    }
    const t = setTimeout(() => setSlow(true), delay);
    return () => clearTimeout(t);
  }, [waiting, delay]);

  const retry = useCallback(() => {
    forced.current = true;
    setRound((n) => n + 1);
  }, []);

  return {
    data: state.data,
    ready: state.ready,
    loading: waiting && slow,
    refreshing: state.ready && state.pending,
    error: state.error,
    retry,
  };
}

/**
 * Runs independent calls at the same time and resolves { name: result }. Put the names of calls that may fail without
 * breaking the page in `optional`: their result is null instead of an error.
 *   parallel({ list: () => ..., options: () => ... }, { optional: ['options'] })
 */
export function parallel(calls, { optional = [] } = {}) {
  const names = Object.keys(calls);
  return Promise.all(names.map((n) => (optional.includes(n) ? Promise.resolve().then(calls[n]).catch(() => null) : Promise.resolve().then(calls[n])))).then((results) =>
    Object.fromEntries(names.map((n, i) => [n, results[i]]))
  );
}
