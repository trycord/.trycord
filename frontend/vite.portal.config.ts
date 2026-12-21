import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The developer portal builds independently of the chat and Activities trees.
export default defineConfig({
  base: '/portal-runtime/',
  publicDir: false,
  plugins: [react()],
  build: {
    outDir: 'dist-portal',
    rollupOptions: {
      input: fileURLToPath(new URL('./portal-only.html', import.meta.url)),
      plugins: [{
        name: 'portal-boundary',
        moduleParsed(module) {
          if (/[/\\](?:activities|games|aether|relay|three)[/\\]/i.test(module.id) || /[/\\]src[/\\]app[/\\]App\.tsx$/.test(module.id))
            this.error('Non-portal module: ' + module.id);
        },
      }],
    },
  },
});
