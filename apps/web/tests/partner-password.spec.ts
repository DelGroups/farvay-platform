import { expect, test } from '@playwright/test';

// Company passwords (ADR 0037): only partner company people, made only with six numbers by email, tries limited.
// This test server accepts the sample code 123456, and only for sample companies.
const PW = 'quiet river tea garden 42';
let ip = 10;
const client = async (playwright: import('@playwright/test').PlaywrightWorkerArgs['playwright'], baseURL: string | undefined) =>
  playwright.request.newContext({ baseURL, extraHTTPHeaders: { 'x-forwarded-for': `198.18.7.${ip++}` } });

test.describe.configure({ mode: 'serial' });
test.beforeEach(({}, info) => test.skip(info.project.name !== 'laptop', 'server rules: one run is enough'));

test('a company member makes a password with emailed numbers, signs in with it, and other devices are signed out', async ({ playwright, baseURL }) => {
  const email = 'password@demo-partner.example';
  const other = await client(playwright, baseURL);
  await other.post('/api/auth/email-otp/send-verification-otp', { data: { email, type: 'sign-in' } });
  expect((await other.post('/api/auth/sign-in/email-otp', { data: { email, otp: '123456' } })).ok()).toBe(true);
  expect((await (await other.get('/api/auth/get-session')).json())?.user?.email).toBe(email);

  const c = await client(playwright, baseURL);
  expect(await (await c.post('/api/auth/email-otp/request-password-reset', { data: { email } })).json()).toEqual({ success: true });
  const short = await c.post('/api/auth/email-otp/reset-password', { data: { email, otp: '123456', password: 'short one' } });
  expect(short.status()).toBe(400);
  expect((await c.post('/api/auth/email-otp/reset-password', { data: { email, otp: '123456', password: PW } })).ok()).toBe(true);
  // the device signed in before the change is signed out
  expect(await (await other.get('/api/auth/get-session')).json()).toBeNull();

  const wrong = await c.post('/api/auth/sign-in/email', { data: { email, password: 'not the password at all' } });
  expect(wrong.status()).toBe(401);
  expect((await c.post('/api/auth/sign-in/email', { data: { email, password: PW } })).ok()).toBe(true);
  expect((await c.get('/api/v1/partner/me')).status()).toBe(200);
});

test('people who are not company members get the same answers and never a password', async ({ playwright, baseURL }) => {
  const c = await client(playwright, baseURL);
  for (const email of ['stranger@example.com', 'laptop@demo-admin.example', 'owner@real-check.example']) {
    expect(await (await c.post('/api/auth/email-otp/request-password-reset', { data: { email } })).json()).toEqual({ success: true });
    expect((await c.post('/api/auth/email-otp/reset-password', { data: { email, otp: '123456', password: PW } })).status()).toBe(400);
    const r = await c.post('/api/auth/sign-in/email', { data: { email, password: PW } });
    expect(r.status()).toBe(401);
    expect((await r.json()).code).toBe('INVALID_EMAIL_OR_PASSWORD');
  }
  // no open sign-up, no password change or link reset beside the emailed numbers
  for (const path of ['/api/auth/sign-up/email', '/api/auth/change-password', '/api/auth/verify-password', '/api/auth/send-verification-email', '/api/auth/request-password-reset', '/api/auth/reset-password'])
    expect((await c.post(path, { data: { email: 'stranger@example.com', password: PW, name: 'x', newPassword: PW, currentPassword: PW } })).status()).toBe(404);
});

test('many wrong passwords on one email make it wait, from any address', async ({ playwright, baseURL }) => {
  const email = 'lock@demo-partner.example';
  const c = await client(playwright, baseURL);
  await c.post('/api/auth/email-otp/request-password-reset', { data: { email } });
  expect((await c.post('/api/auth/email-otp/reset-password', { data: { email, otp: '123456', password: PW } })).ok()).toBe(true);
  for (let i = 0; i < 8; i++) {
    const w = await client(playwright, baseURL); // a new address each time
    expect((await w.post('/api/auth/sign-in/email', { data: { email, password: `wrong guess number ${i}` } })).status()).toBe(401);
  }
  const late = await client(playwright, baseURL);
  const r = await late.post('/api/auth/sign-in/email', { data: { email, password: PW } });
  expect(r.status()).toBe(429);
  // the emailed code still works
  await late.post('/api/auth/email-otp/send-verification-otp', { data: { email, type: 'sign-in' } });
  expect((await late.post('/api/auth/sign-in/email-otp', { data: { email, otp: '123456' } })).ok()).toBe(true);
});
