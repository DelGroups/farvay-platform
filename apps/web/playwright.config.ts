import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { defineConfig } from '@playwright/test';

const PORT = Number(process.env.PORT ?? 3100);

export default defineConfig({
  testDir: 'tests',
  timeout: 90_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    // localhost, not 127.0.0.1: device checks (passkeys) work only on a named host.
    baseURL: process.env.BASE_URL ?? `http://localhost:${PORT}`,
    reducedMotion: 'reduce',
    trace: 'off',
  },
  projects: [
    // Del's real laptop window, and a common phone
    // Each device gets its own address, as two real visitors would: sign-in tries are limited per address.
    { name: 'laptop', testIgnore: /admin-timing/, use: { viewport: { width: 1361, height: 585 }, extraHTTPHeaders: { 'x-forwarded-for': '198.51.100.1' } } },
    { name: 'phone', testIgnore: /admin-timing/, use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, extraHTTPHeaders: { 'x-forwarded-for': '198.51.100.2' } } },
    // Tests that shorten the shared admin session limits run alone, after every other test (they would close other panels).
    { name: 'timing', testMatch: /admin-timing/, dependencies: ['laptop', 'phone'], use: { viewport: { width: 1361, height: 585 }, extraHTTPHeaders: { 'x-forwarded-for': '198.51.100.3' } } },
  ],
  webServer: process.env.BASE_URL
    ? undefined
    : {
        command: `npx next start -p ${PORT}`,
        port: PORT,
        reuseExistingServer: !process.env.CI,
        // Test server: in-memory database with sample companies, sample sign-in code, sandbox payments.
        // TEST_DATABASE_URL runs the same tests against a real Postgres (the CI job "real Postgres"), as production does.
        env: {
          ...(process.env.TEST_DATABASE_URL ? { DATABASE_URL: process.env.TEST_DATABASE_URL } : { FARVAY_MEMORY_DB: '1' }),
          SANDBOX_CODES: '1',
          // No call to the leaked-password service from tests.
          PASSWORD_LEAK_CHECK: '0',
          BETTER_AUTH_URL: `http://localhost:${PORT}`,
          BETTER_AUTH_SECRET: randomBytes(32).toString('hex'),
          // Made-up Google and Apple keys, only to test that both sign-in buttons send the traveller to the right place.
          PARTNER_DEMO_EMAIL: 'owner@demo-partner.example,laptop@demo-partner.example,phone@demo-partner.example,password@demo-partner.example,lock@demo-partner.example,page-laptop@demo-partner.example,page-phone@demo-partner.example,way-laptop@demo-partner.example,way-phone@demo-partner.example',
          PARTNER_DEMO_HOTEL_EMAIL: 'owner@demo-hotel.example,laptop@demo-hotel.example,phone@demo-hotel.example',
          PARTNER_DEMO_TICKET_EMAIL: 'owner@demo-tickets.example,laptop@demo-tickets.example,phone@demo-tickets.example',
          PARTNER_DEMO_TOUR_EMAIL: 'owner@demo-tours.example,laptop@demo-tours.example,phone@demo-tours.example',
          PANEL_REAL_CHECK_EMAIL: 'owner@real-check.example',
          // Admin panel: test owners (open only with sample codes) and a real first owner that must stay closed here.
          ADMIN_DEMO_EMAIL: ['laptop', 'phone', 'roles', 'codes', 'clock', 'limits', 'quiet', 'work'].map((n) => `${n}@demo-admin.example`).concat('probe@demo-check.example', 'fence@demo-check.example', 'page-laptop@demo-page.example:support', 'page-phone@demo-page.example:support', 'case-support@demo-admin.example:support', 'case-money@demo-admin.example:money', 'report-money@demo-admin.example:money', 'report-support@demo-admin.example:support').join(','),
          FIRST_OWNER_EMAIL: 'first@real-check.example',
          // The timing test changes session limits as a test owner; nowhere else may a test team change rules.
          FARVAY_TEST_RULES: '1',
          GOOGLE_CLIENT_ID: 'test-client.apps.googleusercontent.com',
          GOOGLE_CLIENT_SECRET: 'test-secret',
          APPLE_CLIENT_ID: 'com.farvay.test',
          APPLE_TEAM_ID: 'TEAM123456',
          APPLE_KEY_ID: 'KEY1234567',
          APPLE_PRIVATE_KEY: generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
        },
      },
});
