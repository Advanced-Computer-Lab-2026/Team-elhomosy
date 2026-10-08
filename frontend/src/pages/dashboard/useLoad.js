import { useEffect, useState } from 'react';
import { errorMessage } from '../../api/client';

/**
 * Loads data for one dashboard card. Each card loads on its own, so one failing API (or a module that
 * isn't finished yet) only affects that card, never the whole dashboard.
 *   const { data, loading, error } = useLoad(() => api.get('/x').then((r) => r.data), []);
 */
export default function useLoad(loader, deps = []) {
  const [state, setState] = useState({ loading: true, data: null, error: '' });

  useEffect(() => {
    let cancelled = false;
    setState((s) => ({ ...s, loading: true, error: '' }));
    Promise.resolve()
      .then(loader)
      .then((data) => !cancelled && setState({ loading: false, data, error: '' }))
      .catch((err) => !cancelled && setState({ loading: false, data: null, error: errorMessage(err) }));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return state;
}
