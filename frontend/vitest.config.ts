import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { releaseDefines } from './build-version';

export default defineConfig({
  define: releaseDefines,
  plugins: [react()],
  test: {
    environment: 'node',
    include: ['tests/parity/**/*.test.{ts,tsx}'],
  },
});
