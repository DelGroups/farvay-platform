import { expect, test } from '@playwright/test';
import { watch } from './helpers';

// An AI agent's run through the event ticket page (ADR 0036), by names and roles only:
// the list is in the HTML, "Let us choose" finds seats side by side, the seats are kept for real, one failed payment, real codes.
// The programme is the approved design's sample; its dates are days from today in Baku, so they never run out.

// Own addresses, so the guest sign-ins here don't count against other tests' sign-in limit.
test.beforeEach(async ({ context }, info) => {
  await context.setExtraHTTPHeaders({ 'x-forwarded-for': `198.18.9.${10 + (info.project.name === 'phone' ? 1 : 0) + info.retry * 2}` });
});

test('an agent finds an evening, lets the page choose two seats, and pays after one failed try', async ({ page, isMobile }) => {
  const w = watch(page);
  page.setDefaultTimeout(8000);
  // The laptop and phone runs go at the same time: each takes its own price band, so they do not want the same seats.
  const [band, total] = isMobile ? ['B', 100] : ['C', 60];
  // the list is there before any script runs
  const raw = await (await page.request.get('/baku/events')).text();
  expect(raw).toContain('Leyli and Majnun');
  expect(raw).toContain('application/ld+json');

  // found from the sights page
  await page.goto('/baku/tickets');
  await page.getByRole('link', { name: 'Concerts and theatre' }).click();
  await expect(page).toHaveURL(/\/baku\/events$/);
  await page.goto('/baku/events#events-theatre');
  await expect(page.locator('#events')).toHaveText(/Leyli and Majnun/);
  const live = page.waitForResponse((r) => r.url().includes('/api/v1/events/leyli-and-majnun?session=2'));
  await page.goto('/baku/events#event-leyli-and-majnun-s2');
  await live; // the seats sold through Ride2Room are shown as taken
  await expect(page.locator('#h-event')).toHaveText('Leyli and Majnun');
  await expect(page.getByRole('radio', { name: /16 Jan/ })).toBeChecked();
  await expect(page.locator('#event')).toHaveText(/get 70% back/);

  // the page chooses: 2 seats in one band, side by side
  await page.getByRole('combobox', { name: 'Price' }).selectOption(band);
  await page.getByRole('button', { name: 'Find seats' }).click();
  await expect(page.locator('.hseat[aria-pressed=true]')).toHaveCount(2);
  await page.locator('button[form=fseat]').click();
  await expect(page.locator('#details')).toBeVisible();
  // kept for real: the clock shows the server's time and the seats are taken for everyone else
  await expect.poll(async () => (await (await page.request.get('/api/v1/tickets/orders')).json()).orders?.length).toBe(1);
  const kept = (await (await page.request.get('/api/v1/tickets/orders')).json()).orders[0];
  expect(kept).toMatchObject({ status: 'awaiting_payment', total });
  await expect(page.locator('[data-act=soon]').first()).toBeHidden();

  await page.getByLabel('Your name').fill('Anna Weber');
  await page.getByLabel('Email for the tickets').fill('anna@example.com');
  await page.getByRole('button', { name: `Pay ${total} AZN` }).click();
  await expect(page.locator('#pay')).toBeVisible();
  await page.getByRole('button', { name: 'The payment fails' }).click();
  await expect(page.locator('#payerr')).toBeVisible();
  await page.getByRole('button', { name: 'The payment goes through' }).click();
  await expect(page.locator('#booked .tk')).toHaveCount(2);
  await expect(page.locator('#booked .tk').first()).toHaveText(/Test booking FT-/);
  for (const c of await page.locator('#booked .tk .r b').allTextContents()) expect(c).toMatch(/^[A-Z0-9-]{4,}$/);
  const orders = (await (await page.request.get('/api/v1/tickets/orders')).json()).orders;
  expect(orders.map((o: { status: string }) => o.status).sort()).toEqual(['cancelled', 'paid']); // the failed try let its seats go
  expect(orders.find((o: { status: string }) => o.status === 'paid')).toMatchObject({ total, name: 'Anna Weber', email: 'anna@example.com' });
  w.check();
});

test('an event without numbered seats: counters per area', async ({ page }) => {
  const w = watch(page);
  page.setDefaultTimeout(8000);
  await page.goto('/baku/events#event-winter-lights');
  await expect(page.locator('#h-event')).toHaveText('Winter Lights on the Boulevard');
  await page
    .getByRole('group', { name: /^Standing/ })
    .getByRole('button', { name: 'One ticket more' })
    .click();
  await page.locator('button[form=fseat]').click();
  await expect(page.locator('#details')).toBeVisible();
  await expect.poll(async () => (await (await page.request.get('/api/v1/tickets/orders')).json()).orders?.[0]?.tickets?.[0]?.seat?.label).toBe('Standing');
  w.check();
});
