import { fileURLToPath } from 'node:url';
import { defineConfig, searchForWorkspaceRoot, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { releaseDefines } from './build-version';

// The raw index is the dependency-free legacy entry for old deployments and
// desktop builds. In Vite development route web documents to the React entry.
function devClientDocument(): Plugin {
  return {
    name: 'trycord-client-document',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const address = new URL(req.url || '/', 'http://localhost');
        if ((req.method === 'GET' || req.method === 'HEAD') && address.pathname === '/backend.json') {
          // Browser API requests go through Vite's same-origin /api proxy;
          // the production pin must never send a local dev tab to that API.
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Cache-Control', 'no-store');
          res.end(req.method === 'HEAD' ? undefined : '{}');
          return;
        }
        if ((req.method === 'GET' || req.method === 'HEAD') && req.headers.accept?.includes('text/html')) {
          const pathname = address.pathname;
          const belongsElsewhere = /^\/(?:api|uploads|mobile|portal|applications|assets|packages|js|css)(?:\/|$)/.test(pathname);
          if (!belongsElsewhere && (pathname === '/index.html' || !/\.[a-z0-9]+$/i.test(pathname))) {
            req.url = '/client.html' + address.search;
          }
        }
        next();
      });
    },
  };
}

const apiTarget = process.env.TRYCORD_DEV_API || 'http://127.0.0.1:9971';
const clientHtml = fileURLToPath(new URL('./client.html', import.meta.url));

export default defineConfig({
  define: releaseDefines,
  base: './',
  // The actual public site is outside this package. The staging script copies
  // precisely the runtime files the mobile, portal and bundled paths need.
  publicDir: false,
  plugins: [devClientDocument(), react()],
  server: {
    port: 5173,
    fs: { allow: [searchForWorkspaceRoot(process.cwd()), fileURLToPath(new URL('../backend/src/services/voice/relay-maps.json', import.meta.url)), fileURLToPath(new URL('../backend/src/services/voice/relay-motion.mjs', import.meta.url)), fileURLToPath(new URL('../backend/src/services/voice/relay-projectiles.mjs', import.meta.url)), fileURLToPath(new URL('../backend/src/services/activities/voxels/', import.meta.url))] },
    watch: { usePolling: true, interval: 400 },
    proxy: {
      '/api': { target: apiTarget, changeOrigin: true },
      // The gateway's upgrade endpoint is /?ticket=…, not /ws.
      '^/\\?ticket=': { target: apiTarget.replace(/^http/, 'ws'), ws: true },
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: { input: clientHtml },
  },
});
