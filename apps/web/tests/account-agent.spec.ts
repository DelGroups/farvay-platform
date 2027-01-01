import { expect, test, type Page } from '@playwright/test';
import { watch } from './helpers';

// An outside agent (or a person) signs up on the real account page, finds a real booking in My trips,
// takes a copy of their data, deletes the account, and brings it back by signing in again. Names and roles only.

const view = (page: Page) => page.evaluate(() => document.body.dataset.v);
const B = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });

// Its own address per screen size, so sign-in limits do not mix with the other tests running beside it.
// A retry gets a fresh address too: the first try's codes would otherwise trip the sign-in limit.
const addr = (info: { project: { name: string }; retry: number }, first: number) =>
  info.retry ? `198.18.6.${first - 29 + info.retry * 4 + (info.project.name === 'phone' ? 1 : 0)}` : `198.51.100.${first + (info.project.name === 'phone' ? 1 : 0)}`;
test.beforeEach(async ({ context }, info) => {
  await context.setExtraHTTPHeaders({ 'x-forwarded-for': addr(info, 30) });
});

async function code(page: Page, digits: string) {
  const box = page.getByLabel('Code from the email');
  await box.fill('');
  await box.pressSequentially(digits);
}

test('sign up with an email code, see a real trip, take a copy, delete and come back', async ({ page }, info) => {
  const w = watch(page);
  // The wrong code is refused by the server on purpose: that answer is not a page problem.
  const expected = (p: string) => /^400 \/api\/auth\/sign-in\/email-otp$|status of 400 \(BAD_REQUEST\)/.test(p);
  const email = `traveller-${info.project.name}-${Date.now()}@example.com`;

  await page.goto('/account#trips');
  await expect.poll(() => view(page)).toBe('sign-in');
  const cookies = B(page, 'Only the needed ones').first();
  if (await cookies.isVisible()) await cookies.click();

  await page.getByLabel('Your email').fill(email);
  await B(page, 'Continue with email').click();
  await expect(page.locator('#s15b')).toContainText(email);
  await code(page, '654321');
  await expect(page.locator('#e-code')).toHaveText(/not right/);
  await code(page, '123456');

  await expect(page.getByRole('heading', { name: 'What should we call you?' })).toBeVisible();
  await page.getByLabel('Your name').fill('Lena Hoffmann');
  await page.locator('#f15n').getByLabel('Country').selectOption('Azerbaijan');
  await page.locator('#f15n button[type=submit]').click();
  await expect.poll(() => view(page), { timeout: 10000 }).toBe('trips');
  await expect(page.locator('#trips')).toContainText('Nothing here');

  const me = (await (await page.request.get('/api/v1/me')).json()).me;
  expect(me).toMatchObject({ name: 'Lena Hoffmann', email, country: 'Azerbaijan', guest: false });

  // A hotel booked and paid with this account shows up in My trips.
  const checkIn = new Date(Date.now() + 20 * 864e5).toISOString().slice(0, 10);
  const checkOut = new Date(Date.now() + 22 * 864e5).toISOString().slice(0, 10);
  const made = await page.request.post('/api/v1/hotels/bookings', {
    headers: { 'Idempotency-Key': `account-${info.project.name}-${Date.now()}` },
    data: { hotelId: 'harbour', room: 'double', rate: 'flex', stay: { checkIn, checkOut, adults: 2, childAges: [], rooms: 1 }, payAtHotel: false, guestName: 'Lena Hoffmann' },
  });
  expect(made.status()).toBe(201);
  const { payment } = await made.json();
  await page.request.post(`/pay/sandbox/${payment.id}`, { form: { outcome: 'succeeded' }, maxRedirects: 0 });
  expect((await (await page.request.get('/api/v1/me/trips')).json()).upcoming[0]).toMatchObject({ kind: 'hotel', status: 'confirmed' });
  await page.reload();
  await expect(page.locator('#trips')).toContainText('Harbour Light Hotel');
  await expect(page.locator('#trips')).toContainText(/Booked, \d+ AZN/);

  // A copy of everything, as a file.
  await page.goto('/account#memory');
  const [file] = await Promise.all([page.waitForEvent('download'), B(page, 'Send me the file').click()]);
  const copy = JSON.parse(await (await file.createReadStream()).toArray().then((c) => Buffer.concat(c).toString()));
  expect(copy.profile.email).toBe(email);
  expect(copy.hotelBookings).toHaveLength(1);
  expect(JSON.stringify(copy)).not.toMatch(/accessToken|"token"|password/);

  // Delete: signed out at once, and the account answers no more.
  await B(page, 'Delete').click();
  await B(page, 'Delete the account').click();
  await expect.poll(() => view(page)).toBe('sign-in');
  expect((await page.request.get('/api/v1/me')).status()).toBe(401);

  // Signing in again within 30 days brings it back, with the trip.
  await page.getByLabel('Your email').fill(email);
  await B(page, 'Continue with email').click();
  await code(page, '123456');
  await expect.poll(() => view(page), { timeout: 10000 }).not.toBe('sign-in');
  expect((await (await page.request.get('/api/v1/me')).json()).me.name).toBe('Lena Hoffmann');
  expect((await (await page.request.get('/api/v1/me/trips')).json()).upcoming).toHaveLength(1);

  // Sign out on this device.
  await page.goto('/account#account');
  await B(page, 'Sign out').first().click();
  await expect.poll(() => view(page)).toBe('sign-in');
  expect((await page.request.get('/api/v1/me')).status()).toBe(401);

  expect(w.problems.filter((p) => !expected(p))).toEqual([]);
});

test('Google opens Google’s own window when its keys are set; face or fingerprint is not offered yet', async ({ page }) => {
  await page.route('https://accounts.google.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<h1>Google</h1>' }));
  await page.goto('/account#sign-in');
  const cookies = B(page, 'Only the needed ones').first();
  if (await cookies.isVisible()) await cookies.click();
  await expect(page.getByRole('button', { name: 'Continue with Apple' })).toBeVisible();
  await expect(page.locator('[data-act=passkey]')).toBeHidden();
  await B(page, 'Continue with Google').click();
  await page.waitForURL(/accounts\.google\.com/);
  expect(new URL(page.url()).searchParams.get('redirect_uri')).toMatch(/\/api\/auth\/callback\/google$/);
});

test('the account API: only your own account, and no sample person on the page', async ({ page, request }) => {
  expect((await request.get('/api/v1/me')).status()).toBe(401);
  expect((await request.get('/api/v1/me/trips')).status()).toBe(401);
  expect((await request.get('/api/v1/me/export')).status()).toBe(401);
  expect((await request.delete('/api/v1/me')).status()).toBe(401);
  expect((await request.get('/api/cron/purge')).status()).toBe(404);
  expect(await (await request.get('/api/v1/sign-in-ways')).json()).toMatchObject({ emailCode: true, passkey: false });
  expect((await request.get('/sign-in', { maxRedirects: 0 })).headers().location).toMatch(/\/account#sign-in$/);
  expect((await request.get('/help', { maxRedirects: 0 })).headers().location).toMatch(/\/account#help$/);

  // Signed out, the page shows nobody's account: the design's sample traveller never appears.
  await page.goto('/account#account');
  await expect.poll(() => view(page)).toBe('sign-in');
  await page.goto('/account#help');
  await expect(page.locator('body')).not.toContainText('Anna Weber');
});

test('"Partner with us" really sends the application, and signing in with that email confirms it', async ({ page }, info) => {
  const email = `apply-page-${info.project.name}-${Date.now()}@demo-partner.example`;
  // Its own address, so the sign-in limit is not shared with the other sign-ins in this file.
  await page.context().setExtraHTTPHeaders({ 'x-forwarded-for': addr(info, 32) });
  await page.goto('/account#partners');
  await expect.poll(() => view(page)).toBe('partners');
  const cookies = B(page, 'Only the needed ones').first();
  if (await cookies.isVisible()) await cookies.click();
  const form = page.locator('#f38');
  await form.getByLabel('What you offer').selectOption('car');
  await form.getByLabel('Company or driver name').fill('Page Lane Cars');
  await form.getByLabel('Email').fill(email);
  await form.getByLabel('Phone').fill('+994 50 123 45 67');
  const sent = page.waitForResponse((r) => r.url().endsWith('/api/v1/partner-applications') && r.request().method() === 'POST');
  await form.getByRole('button', { name: 'Send' }).click();
  const res = await sent;
  expect(res.status()).toBe(201);
  const app = await res.json();
  expect(app).toMatchObject({ emailChecked: false });
  await expect.poll(() => view(page)).toBe('partner-sent');
  await expect(page.locator('#toasts')).toContainText(`sign in with ${email}`);

  // Someone else also sends an application with this email.
  const other = await page.request.post('/api/v1/partner-applications', { data: { service: 'hotel', company: 'Not <b>Mine</b> Hotel', email } });
  expect(other.status()).toBe(201);
  const otherId = (await other.json()).id as string;

  // Signing in with that email proves the email, not who applied: the page asks about each application, newest first.
  await page.goto('/account#sign-in');
  await page.getByLabel('Your email').fill(email);
  // The code exists once the server has sent it.
  const codeSent = page.waitForResponse((r) => r.url().endsWith('/api/auth/email-otp/send-verification-otp'));
  await B(page, 'Continue with email').click();
  expect((await codeSent).status()).toBe(200);
  await code(page, '123456');
  const dialog = page.getByRole('dialog', { name: 'Did you apply to work with Ride2Room?' });
  await expect(dialog).toBeVisible({ timeout: 15000 });
  await expect(dialog).toContainText('Not <b>Mine</b> Hotel');
  const gone = page.waitForResponse((r) => r.url().endsWith(`/api/v1/partner-applications/${otherId}/not-mine`));
  await dialog.getByRole('button', { name: 'Not me' }).click();
  expect((await gone).status()).toBe(200);

  // Next time it asks about the one this person really sent.
  await page.goto('/robots.txt');
  await page.goto('/account');
  await expect(dialog).toBeVisible({ timeout: 15000 });
  await expect(dialog).toContainText('Page Lane Cars');
  const yes = page.waitForResponse((r) => r.url().endsWith(`/api/v1/partner-applications/${app.id}/confirm-email`));
  await dialog.getByRole('button', { name: 'Yes, it was me' }).click();
  expect((await yes).status()).toBe(200);
  expect(await (await page.request.get('/api/v1/partner-applications/mine')).json()).toEqual({ applications: [] });
});
