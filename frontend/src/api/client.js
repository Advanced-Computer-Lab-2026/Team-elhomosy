import axios from 'axios';

/**
 * Use this everywhere instead of plain axios/fetch:
 *   import api from '../../api/client';
 *   const { data } = await api.get('/advisors');
 */
const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  withCredentials: true, // send the httpOnly login cookie
});

// DEV ONLY: before Module 1's login is done, you can paste a token from
// `npm run token -- <email>` into the browser console:
//   localStorage.setItem('devToken', '<token>'); location.reload();
api.interceptors.request.use((config) => {
  if (import.meta.env.DEV) {
    const devToken = localStorage.getItem('devToken');
    if (devToken) config.headers.Authorization = `Bearer ${devToken}`;
  }
  return config;
});

// A successful change (POST/PUT/PATCH/DELETE) tells the sidebar counts and the bell to refresh (api/sharedRead.js).
const mutationListeners = new Set();
export const onMutation = (cb) => {
  mutationListeners.add(cb);
  return () => mutationListeners.delete(cb);
};
/** Tells the sidebar counts and the bell to refresh now (the assistant calls it after a confirmed change). */
export const notifyMutation = () => mutationListeners.forEach((cb) => cb());
api.interceptors.response.use((res) => {
  const method = (res.config?.method ?? 'get').toLowerCase();
  const url = res.config?.url ?? '';
  // a chat message with the assistant changes nothing by itself, so it doesn't refresh the counts (it calls notifyMutation
  // when a confirmed change really happened)
  if (method !== 'get' && !url.includes('/auth/login') && !url.includes('/auth/logout') && !url.includes('/assistant/')) notifyMutation();
  return res;
});

/** Turn any axios error into a readable message for the UI. */
export const errorMessage = (err) => err?.response?.data?.message || err?.message || 'Something went wrong';

export default api;
