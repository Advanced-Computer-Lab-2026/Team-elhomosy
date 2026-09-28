import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The proxy forwards /api/* to the backend, so the browser sees ONE origin
// (no CORS problems, and the login cookie just works).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:5000' },
  },
});
