import { expect, test } from '@playwright/test';
import sharp from 'sharp';
import { watch } from './helpers';

const key = () => `cp-${Math.random().toString(36).slice(2)}-${Date.now()}`;

// The partner panel's camera step sends a real photo (ADR 0019): the car page then shows it, waiting for the team's check.
test('a company sends its car photos from the panel and sees them waiting for the check', async ({ page }, info) => {
  const w = watch(page);
  await page.context().setExtraHTTPHeaders({ 'x-forwarded-for': `198.51.100.${info.project.name === 'phone' ? 81 : 82}` });
  await page.goto('/partner#signin');
  await page.locator('#i-who').fill(`${info.project.name}@demo-partner.example`);
  await page.locator('#f-in button[type=submit]').click();
  await page.locator('#i-code').pressSequentially('123456');
  await expect.poll(() => page.evaluate(() => document.body.dataset.v), { timeout: 10000 }).toBe('today');

  const plate = `77-PP-${String(Date.now()).slice(-4)}`;
  const added = await page.request.post('/api/v1/partner/cars', {
    headers: { 'Idempotency-Key': key() },
    data: { model: 'Hyundai Sonata, black', plate, year: 2024, car: 'sedan', level: 'comfort' },
  });
  expect(added.status(), await added.text()).toBe(201);
  const { car } = await added.json();
  await page.reload();
  await expect.poll(() => page.evaluate(() => document.body.dataset.v), { timeout: 10000 }).toBe('today');
  await page.goto(`/partner#car-${car.id}`);
  await expect(page.getByText('0 of 10 photos are there')).toBeVisible();
  await page.getByRole('link', { name: 'Go on with the photos' }).click();
  await expect(page.getByRole('heading', { name: 'Front corner' })).toBeVisible();

  // A big phone photo (over 4 MB): the page makes it smaller before sending.
  const photo = await sharp({ create: { width: 4000, height: 3000, channels: 3, background: '#808080', noise: { type: 'gaussian', mean: 128, sigma: 40 } } })
    .jpeg({ quality: 95 })
    .toBuffer();
  expect(photo.byteLength).toBeGreaterThan(4 * 1024 * 1024);
  const upload = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/photos'));
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Take the photo' }).click();
  await (await chooser).setFiles({ name: 'front.jpg', mimeType: 'image/jpeg', buffer: photo });
  expect((await upload).status()).toBe(201); // the server refuses anything over 4 MB, so the page sent less
  await expect(page.getByRole('heading', { name: 'Back corner' })).toBeVisible();

  // Not a photo: the page says why, and stays on the same shot.
  const again = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Take the photo' }).click();
  await (await again).setFiles({ name: 'note.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
  await expect(page.getByRole('alert').filter({ hasText: 'not a photo' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Back corner' })).toBeVisible();

  await page.goto(`/partner#car-${car.id}`);
  await expect(page.getByText('1 of 10 photos are there')).toBeVisible();
  const item = page.locator('.shots li').first();
  await expect(item).toContainText('Sent. We check it soon');
  await expect.poll(() => item.locator('img').evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth)).toBeGreaterThan(0);
  // Another company's person cannot fetch it.
  const src = await item.locator('img').getAttribute('src');
  const stranger = await page.context().browser()!.newContext({ baseURL: test.info().project.use.baseURL });
  expect((await stranger.request.get(src!)).status()).toBe(401);
  await stranger.close();
  // Tidy: the test car is removed.
  await page.request.delete(`/api/v1/partner/cars/${car.id}`, { headers: { 'Idempotency-Key': key() } });
  expect(w.problems.filter((x) => !/^415 .*\/photos$|status of 415/.test(x))).toEqual([]);
});
