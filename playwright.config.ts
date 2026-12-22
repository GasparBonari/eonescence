import { defineConfig } from '@playwright/test';

/**
 * Browser smoke tests against the production build.
 * Set PLAYWRIGHT_CHANNEL=chrome to use an installed Google Chrome instead of
 * Playwright's bundled Chromium (`npx playwright install chromium`).
 */
const channel = process.env.PLAYWRIGHT_CHANNEL;

export default defineConfig({
  testDir: 'e2e',
  timeout: 30_000,
  // Software 3D takes longer than the default 5 seconds to show the village.
  expect: { timeout: 15_000 },
  use: {
    baseURL: 'http://localhost:4173',
    viewport: { width: 1440, height: 900 },
    ...(channel ? { channel } : {}),
    launchOptions: { args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] },
  },
  webServer: {
    command: 'npm run build && npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
