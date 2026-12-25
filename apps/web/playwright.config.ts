import { randomBytes } from 'node:crypto';
import { defineConfig } from '@playwright/test';

const PORT = Number(process.env.PORT ?? 3100);

export default defineConfig({
  testDir: 'tests',
  timeout: 90_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: process.env.BASE_URL ?? `http://127.0.0.1:${PORT}`,
    reducedMotion: 'reduce',
    trace: 'off',
  },
  projects: [
    // Del's real laptop window, and a common phone
    { name: 'laptop', use: { viewport: { width: 1361, height: 585 } } },
    { name: 'phone', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
  webServer: process.env.BASE_URL
    ? undefined
    : {
        command: `npx next start -p ${PORT}`,
        port: PORT,
        reuseExistingServer: !process.env.CI,
        // Test server: in-memory database with sample companies, sample sign-in code, sandbox payments.
        env: {
          FARVAY_MEMORY_DB: '1',
          SANDBOX_CODES: '1',
          BETTER_AUTH_URL: `http://127.0.0.1:${PORT}`,
          BETTER_AUTH_SECRET: randomBytes(32).toString('hex'),
        },
      },
});
