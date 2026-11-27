// Talks to the Module 6 backend. Adjust the import if api/client.js exports differently.
import api from '../../api/client.js';
import { invalidateShared, sharedRead } from '../../api/sharedRead';

export async function fetchTerms() {
  const { data } = await api.get('/catalogue/terms');
  return data.items;
}

export async function createTerm(payload) {
  const { data } = await api.post('/catalogue/terms', payload);
  invalidateShared('term:');
  return data.term;
}

export async function updateTerm(id, payload) {
  const { data } = await api.put(`/catalogue/terms/${id}`, payload);
  invalidateShared('term:');
  return data.term;
}
/**
 * The current term and its deadlines: ONE shared, cached read for every page that needs it (the Homes, ...), so it is not
 * fetched again by each page. Rejects with the server's 404 when there is no current term; readCurrentTerm gives null instead.
 * Setting or editing a term empties the cache (see createTerm / updateTerm and TermsPage).
 */
export const CURRENT_TERM_KEY = 'term:current';
export function fetchCurrentTerm({ force = false } = {}) {
  return sharedRead(CURRENT_TERM_KEY, () => api.get('/catalogue/terms/current').then((r) => r.data), { ttl: 60000, force });
}
export const readCurrentTerm = (opts) =>
  fetchCurrentTerm(opts).catch((err) => {
    if (err?.response?.status === 404) return null;
    throw err;
  });
