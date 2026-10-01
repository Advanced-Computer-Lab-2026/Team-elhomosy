import axios from "axios";

/**
 * Use this everywhere instead of plain axios/fetch:
 *   import api from '../../api/client';
 *   const { data } = await api.get('/advisors');
 */
const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "/api",
  withCredentials: true, // send the httpOnly login cookie
});
headers: {
  Authorization: `Bearer ${localStorage.getItem("token") || localStorage.getItem("devToken")}`;
}

// DEV ONLY: before Module 1's login is done, you can paste a token from
// `npm run token -- <email>` into the browser console:
//   localStorage.setItem('devToken', '<token>'); location.reload();
api.interceptors.request.use((config) => {
  if (import.meta.env.DEV) {
    const devToken = localStorage.getItem("devToken");
    if (devToken) config.headers.Authorization = `Bearer ${devToken}`;
  }
  return config;
});

/** Turn any axios error into a readable message for the UI. */
export const errorMessage = (err) =>
  err?.response?.data?.message || err?.message || "Something went wrong";

export default api;
