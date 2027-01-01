import { expect, test, type BrowserContext, type Page } from '@playwright/test';

// Shared by the admin panel tests: a person with a virtual device (passkey) and the sample email code.


type Device = { addDevice: (n?: string) => Promise<unknown>; confirmDevice: () => Promise<unknown> };
declare global {
  interface Window {
    farvayDevice: Device;
  }
}

// A fresh address range each run: sign-in tries are limited per address, and a local test server may be reused.
let ip = 1 + Math.floor(Math.random() * 200);
export async function person(context: BrowserContext, email: string) {
  const origin = new URL(test.info().project.use.baseURL ?? 'http://localhost:3100').origin;
  await context.setExtraHTTPHeaders({ 'x-forwarded-for': `203.0.113.${ip++ % 250}`, origin });
  const page = await context.newPage();
  await page.goto('/robots.txt');
  await page.addScriptTag({ url: '/live/webauthn.js' });
  const cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true },
  });
  const signIn = async () => {
    const sent = await page.request.post('/api/auth/email-otp/send-verification-otp', { data: { email, type: 'sign-in' } });
    expect(sent.ok(), await sent.text()).toBe(true);
    const r = await page.request.post('/api/auth/sign-in/email-otp', { data: { email, otp: '123456' } });
    expect(r.ok(), await r.text()).toBe(true);
  };
  const run = (what: 'addDevice' | 'confirmDevice') =>
    page.evaluate(async (w) => {
      try {
        await window.farvayDevice[w]();
        return 'ok';
      } catch (e) {
        return String((e as { code?: string }).code || (e as Error).message);
      }
    }, what);
  const newDevice = async () => {
    await cdp.send('WebAuthn.removeVirtualAuthenticator', { authenticatorId });
    await cdp.send('WebAuthn.addVirtualAuthenticator', {
      options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true },
    });
  };
  const api = (p: Page = page) => ({
    get: (u: string) => p.request.get(u),
    post: (u: string, data: unknown = {}) => p.request.post(u, { data }),
    patch: (u: string, data: unknown) => p.request.patch(u, { data }),
  });
  return { page, signIn, run, newDevice, api: api(), signOut: () => page.evaluate(() => fetch('/api/auth/sign-out', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).then((r) => r.status)) };
}
export const code = async (r: { json: () => Promise<{ error?: { code: string } }> }) => (await r.json()).error?.code;
