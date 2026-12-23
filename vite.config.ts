import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // Relative asset paths: the build works at a domain root or under any subpath (docs/DEPLOYMENT.md).
  base: './',
  plugins: [react()],
  worker: { format: 'es' },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    // Only to stop a test that hangs: the longest play whole runs and take up to 18 s when the computer is hot and busy.
    testTimeout: 60_000,
  },
});
