import { expect, test, type Page } from '@playwright/test';
import { watch } from './helpers';

// The approved account page's review (W29) for a past tour with a company on Ride2Room (ADR 0045): "Write a review" in
// My trips, the tour's own "what was good", and the review sent once to the server. The server parts are in
// reviews-kinds.spec.ts; here the traveller and the trip are stand-ins, since a finished tour needs a day that has passed.

const view = (page: Page) => page.evaluate(() => document.body.dataset.v);

test('a past tour has "Write a review", and sending it writes the review once', async ({ page }) => {
  const w = watch(page);
  const link = '/api/v1/tours/bookings/tb-1/review';
  let sent: { body: unknown; key: string | null } | null = null;
  const trip = {
    id: 'tb-1',
    kind: 'tour',
    ref: 'TR-1',
    title: 'Gobustan and the mud volcanoes',
    date: '2026-12-20',
    when: '2026-12-20, 09:00, 2 people',
    status: 'paid',
    total: 180,
    currency: 'AZN',
    tab: 'past',
    links: { self: '/api/v1/tours/bookings/tb-1', page: '/baku/tours#tour-gobustan' },
    review: 'can',
    reviewLink: link,
  };
  // The rest of the signed-in page asks for these too: an empty stand-in each, since the traveller is a stand-in.
  await page.route('**/api/v1/partner-applications/mine', (r) => r.fulfill({ json: { applications: [] } }));
  await page.route('**/api/v1/support/cases', (r) => r.fulfill({ json: { cases: [] } }));
  await page.route('**/api/auth/get-session', (r) => r.fulfill({ json: { user: { id: 'u1', isAnonymous: false }, session: {} } }));
  await page.route('**/api/v1/me', (r) => r.fulfill({ json: { me: { id: 'u1', name: 'Lena Hoffmann', email: 'lena@example.com', country: 'Germany', guest: false, signInWith: {} } } }));
  await page.route('**/api/v1/me/trips', (r) => r.fulfill({ json: { requests: [], upcoming: [], past: [trip], cancelled: [] } }));
  await page.route(`**${link}`, (r) => {
    sent = { body: r.request().postDataJSON(), key: r.request().headers()['idempotency-key'] ?? null };
    return r.fulfill({ status: 201, json: { review: { kind: 'tour', stars: 4 } } });
  });

  await page.goto('/account#trips--past');
  await expect.poll(() => view(page)).toBe('trips');
  const cookies = page.getByRole('button', { name: 'Only the needed ones' }).first();
  if (await cookies.isVisible()) await cookies.click();
  await page.getByRole('link', { name: 'Review Gobustan and the mud volcanoes' }).click();
  await expect.poll(() => view(page)).toBe('review');
  await expect(page.locator('#h-rev')).toHaveText('How was the tour?');
  await expect(page.locator('#review')).toContainText('Good guide');

  await page.locator('#f29 button[type=submit]').click();
  await expect(page.locator('#e-star')).toHaveText('Choose the stars first.');
  await page.getByLabel('4 stars').check({ force: true });
  await page.locator('#f29 label.ch', { hasText: 'Good guide' }).locator('input').check({ force: true });
  await page.getByLabel('Tell other travellers, if you like').fill('Great day, thank you.');
  await page.locator('#f29 button[type=submit]').click();
  await expect.poll(() => view(page)).toBe('trips');
  expect(sent).toMatchObject({ body: { stars: 4, tags: ['Good guide'], text: 'Great day, thank you.' } });
  expect(sent!.key).toBeTruthy();
  await expect(page.locator('#trips')).toContainText('Reviewed, thank you');
  w.check();
});
