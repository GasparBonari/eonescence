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
    // Tests that play whole runs take 3–5 s when the computer is busy, near Vitest's default of 5 s.
    testTimeout: 15_000,
  },
});
