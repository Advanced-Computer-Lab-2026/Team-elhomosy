import api from '../../api/client';
import { COUNT_TTL, sharedRead } from '../../api/sharedRead';

/**
 * Shared by every Home loader. A Home starts ALL its requests at the same time (api/sharedRead's cached reads included), so the
 * first view takes as long as the slowest one, not the sum.
 */
export { readCurrentTerm } from '../../modules/m06-catalogue/termsApi';

/** The same cached read as the bell in the page header ('unread-count'): one request for the whole app. */
export const readUnread = () =>
  sharedRead('unread-count', () => api.get('/notifications/unread-count').then((r) => r.data.unreadCount ?? 0), { ttl: COUNT_TTL }).catch(() => 0);

/** An optional request: when it fails the Home still shows, without that part. */
export const soft = (promise, fallback = null) => Promise.resolve(promise).catch(() => fallback);

/** One GET, resolved to its body. `signal` lets useApi cancel it when the Home is left. */
export const get = (url, params, signal) => api.get(url, { params, signal }).then((r) => r.data);
