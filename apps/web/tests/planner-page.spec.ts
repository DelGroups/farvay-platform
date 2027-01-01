import { expect, test } from '@playwright/test';
import { watch, ownAddress } from './helpers';

ownAddress(test, 1);

// The trip planner (W35) on the site: "Get offers for all" signs in with an email code and sends the whole plan as real
// requests (ADR 0026). Baku's hotels are asked; a town with no hotels on Ride2Room yet says so.
test('a planned trip sends real requests to drivers and Baku hotels', async ({ page }, info) => {
  const w = watch(page);
  const mail = `planner-${info.project.name}@example.com`;
  const first = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
  await page.goto(`/plan#plan--${first}--2a0k--baku2-gabala1-sheki1`);
  await expect(page.locator('html')).toHaveAttribute('data-live', 'on');
  await page.getByRole('button', { name: 'Get offers for all' }).first().click();
  await expect(page.locator('#ask')).toBeVisible();
  // Towns with no hotels on Ride2Room yet say so before anything is sent.
  await expect(page.locator('#ask')).toContainText('No hotels there on Ride2Room yet');
  await page.locator('#fask [data-nobag]').check();
  await page.locator('#fask input[name=cls][value="sedan.comfort"]').check();
  await page.locator('#d-name').fill('Alex Morgan');
  await page.locator('#d-mail').fill(mail);
  const code = page.waitForResponse((r) => r.url().includes('/send-verification-otp'));
  await page.locator('#fask [type=submit]').click();
  await code;
  await page.locator('#code35-in').fill('123456');
  const made = page.waitForResponse((r) => r.url().endsWith('/api/v1/trips') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Send the requests' }).click();
  const res = await made;
  expect(res.status()).toBe(201);
  const { trip } = await res.json();
  // Airport to Baku, Baku to Gabala, Gabala to Sheki, Sheki to the airport; and a driver for each planned day in a town
  // that needs one ("day by day"), as many as the page said it would ask.
  const asked = (await page.evaluate('asks()')) as { day: number; town: number }; // the design's own count
  const rides = trip.rides as { kind: string }[];
  expect(rides.filter((r) => r.kind === 'transfer')).toHaveLength(4);
  expect(rides.filter((r) => r.kind === 'hourly')).toHaveLength(asked.day + asked.town);
  expect(asked.town).toBeGreaterThan(0);
  expect(trip.stays.map((s: { town: string; status: string }) => [s.town, s.status])).toEqual([
    ['Baku', 'asked'],
    ['Gabala', 'no_hotels_yet'],
    ['Sheki', 'no_hotels_yet'],
  ]);
  const sent = page.locator('#sent');
  await expect(sent.locator('h1')).toHaveText(/requests sent, Alex/);
  await expect(sent).toContainText('Hotels in Gabala');
  await expect(sent).toContainText('No hotels there are on Ride2Room yet');
  await expect(sent.locator('a[href="/account#trips"]')).toBeVisible();
  await expect(sent.locator('[data-act=book]')).toBeHidden();
  // The traveller's own trips list it.
  const mine = await (await page.request.get('/api/v1/trips')).json();
  expect(mine.trips[0].id).toBe(trip.id);
  // My trips opens the whole plan for a request sent from it, not the single ride.
  const reqs = (await (await page.request.get('/api/v1/me/trips')).json()).requests as { links: { plan?: string } }[];
  expect(reqs.length).toBeGreaterThan(0);
  for (const r of reqs) expect(r.links.plan).toMatch(new RegExp(`^/plan\\?trip=${trip.id}(#|$)`));
  w.check();
});
