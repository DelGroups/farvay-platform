import { expect, type Page, test } from '@playwright/test';
import { watch } from './helpers';

// The approved company sign-in (2027-01-01): the page's own preview opens the panel from the password form, the Google
// button and the new-password form; on the site each of them waits for the server (ADR 0037).
const view = (page: Page) => page.evaluate(() => document.body.dataset.v);
const PW = 'green lantern bay walk 19';

test('a company person makes a password with emailed numbers, then signs in with it', async ({ page }, info) => {
  const w = watch(page);
  const email = `page-${info.project.name}@demo-partner.example`;
  await page.goto('/partner#signin');
  // A wrong password is refused by the server and the panel stays shut.
  await page.locator('#i-who').fill(email);
  await page.locator('#i-pw').fill('no password made yet');
  await page.locator('#f-pass button[type=submit]').click();
  await expect(page.locator('#e-pw')).toBeVisible();
  expect(await view(page)).toBe('signin');
  expect((await page.request.get('/api/v1/partner/me')).status()).toBe(401);

  await page.getByRole('link', { name: 'Forgot password?' }).click();
  await expect.poll(() => view(page)).toBe('forgot');
  await page.locator('#i-fg').fill(email);
  await page.locator('#f-forgot button[type=submit]').click();
  await expect.poll(() => view(page)).toBe('code');
  await page.locator('#i-code').pressSequentially('123456');
  await expect(page.getByRole('heading', { name: 'Choose a new password' })).toBeVisible();
  await page.locator('#i-np').fill('too short');
  await page.locator('#f-new button[type=submit]').click();
  await expect(page.locator('#e-np')).toBeVisible();
  await page.locator('#i-np').fill(PW);
  await page.locator('#f-new button[type=submit]').click();
  await expect.poll(() => view(page), { timeout: 10000 }).toBe('today');
  expect((await page.request.get('/api/v1/partner/me')).status()).toBe(200);

  // Sign out, then in again with the new password.
  await page.request.post('/api/auth/sign-out', { data: {} });
  await page.goto('about:blank');
  await page.goto('/partner#signin');
  await expect.poll(() => view(page)).toBe('signin');
  await page.locator('#i-who').fill(email);
  await page.locator('#i-pw').fill(PW);
  await page.locator('#f-pass button[type=submit]').click();
  await expect.poll(() => view(page), { timeout: 10000 }).toBe('today');
  // The only failed requests are the refusals this test asked for (the wrong password and the browser's 401s for them).
  expect(w.problems.filter((p) => !/401 \/api\/auth\/sign-in\/email|401 \/api\/v1\/partner\/me|status of 401/.test(p))).toEqual([]);
});

test('"Continue with Google" goes to Google and does not open the panel by itself', async ({ page }) => {
  await page.route('https://accounts.google.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<title>Google</title>' }));
  await page.goto('/partner#signin');
  const g = page.getByRole('button', { name: 'Continue with Google' });
  await expect(g).toBeVisible(); // this test server has (made-up) Google keys
  await g.click();
  await page.waitForURL(/accounts\.google\.com/);
});

test('a new company sends its details from "Join as a company"', async ({ page }, info) => {
  test.skip(info.project.name === 'phone', 'one size is enough');
  await page.goto('/partner#join');
  await expect.poll(() => view(page)).toBe('join');
  await page.locator('#j-co').fill('Silk Road Tours Test');
  await page.locator('#j-who').fill('Test Person');
  await page.locator('#j-mail').fill(`join-${Date.now()}@example.com`);
  await page.locator('#j-tel').fill('+994 50 123 45 67');
  const sent = page.waitForResponse((r) => r.url().endsWith('/api/v1/partner-applications') && r.request().method() === 'POST');
  await page.locator('#f-join button[type=submit]').click();
  expect((await sent).status()).toBe(201);
  await expect.poll(() => view(page)).toBe('sent');
});
