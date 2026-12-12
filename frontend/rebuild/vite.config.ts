import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The rebuild lives beside the client it is replacing, and reads the canonical
// token library from `frontend/assets` rather than copying the brand values.
// The dev server therefore has to be allowed to read the parent directories.
const here = fileURLToPath(new URL('.', import.meta.url));
const frontendRoot = fileURLToPath(new URL('..', import.meta.url));

// Outside Docker the backend is on the host; inside the dev compose stack it
// is the application container, so the target is an answer, not a constant.
const apiTarget = process.env.TRYCORD_DEV_API || 'http://127.0.0.1:9971';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // The dev server runs in a Linux container over a Windows bind mount,
    // where native file events are not delivered. Polling is what makes an
    // edit on the host actually reach the browser.
    watch: { usePolling: true, interval: 400 },
    fs: { allow: [here, frontendRoot] },
    // In development the backend runs on 9971 (natively or in Docker); the
    // rebuild talks to the same API as the client it is replacing.
    proxy: {
      '/api': { target: apiTarget, changeOrigin: true },
      // The preserved gateway's endpoint is /?ticket=…, not /ws. Match
      // only that upgrade path so normal page routes and Vite HMR stay here.
      '^/\\?ticket=': { target: apiTarget.replace(/^http/, 'ws'), ws: true },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
  },
});
