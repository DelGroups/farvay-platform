import { expect, test } from '@playwright/test';
import { watch } from './helpers';

// After signing in, every traveller page shows the person's initial and leads to their account, not "Sign in";
// after signing out, "Sign in" comes back.
const PAGES = ['/', '/baku', '/baku/transfers', '/baku/hotels', '/baku/tickets'];

test.beforeEach(async ({ context }, info) => {
  await context.setExtraHTTPHeaders({ 'x-forwarded-for': info.project.name === 'phone' ? '198.51.100.61' : '198.51.100.60' });
});

test('the header follows sign-in and sign-out on every page', async ({ page }, info) => {
  const w = watch(page);
  const email = `header-${info.project.name}-${Date.now()}@example.com`;
  await page.goto('/');
  await expect(page.locator('a[href="/account#sign-in"]').first()).toBeAttached();

  await page.request.post('/api/auth/email-otp/send-verification-otp', { data: { email, type: 'sign-in' } });
  await page.request.post('/api/auth/sign-in/email-otp', { data: { email, otp: '123456' } });
  await page.request.patch('/api/v1/me', { data: { name: 'Leyla Aliyeva', country: 'AZ' } });

  for (const path of PAGES) {
    await page.goto(path);
    await expect(page.locator('a[href="/account#sign-in"]')).toHaveCount(0);
    const me = page.locator('a.fv-me-btn[href="/account#account"]');
    await expect(me).toHaveCount(1);
    await expect(me.locator('.fv-vh')).toHaveText('Your account');
    await expect(me.locator('.fv-av')).toHaveText('L');
    await expect(page.locator('a[href="/account#account"]', { hasText: 'Your account' }).first()).toBeAttached();
  }

  // Coming back to a page: the right state is there before the server answers (no "Sign in" flash).
  await page.route('**/api/auth/get-session', async (r) => {
    await new Promise((d) => setTimeout(d, 1500));
    await r.continue().catch(() => {});
  });
  await page.goto('/baku');
  await expect(page.locator('a.fv-me-btn .fv-av')).toHaveText('L', { timeout: 1000 });
  await page.unroute('**/api/auth/get-session');

  await page.evaluate(() => fetch('/api/auth/sign-out', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }));
  await page.goto('/baku/hotels');
  await expect(page.locator('a.fv-btn[href="/account#sign-in"]')).toHaveText('Sign in');
  await expect(page.locator('a.fv-me-btn')).toHaveCount(0);
  w.check();
});
