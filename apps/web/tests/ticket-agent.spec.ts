import { expect, test, type Page } from '@playwright/test';
import { watch } from './helpers';

// An AI agent's run through the ticket pages, by names and roles only. Ported from the approved design's own agent test.

/** The next Monday at least 4 days away: two places are closed on Mondays, which the list must show. */
function nextMonday() {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + 4);
  while (d.getDay() !== 1) d.setDate(d.getDate() + 1);
  return d;
}
const long = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const short = (d: Date) => d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

async function pickDay(page: Page, d: Date) {
  const day = page.getByRole('button', { name: long(d), exact: true });
  for (let i = 0; i < 3 && !(await day.isVisible()); i++) await page.getByRole('button', { name: 'Next month' }).click();
  await day.click();
}

test('an agent books two places and a boat, with one failed payment', async ({ page, isMobile }) => {
  const w = watch(page);
  page.setDefaultTimeout(8000);
  const mon = nextMonday(),
    tue = new Date(mon.getTime() + 864e5);
  await page.goto('/baku/tickets');

  await page.getByRole('combobox', { name: 'What' }).click();
  await page.getByRole('option', { name: /^Fire and mud/ }).click();
  if (isMobile) await page.getByRole('button', { name: /^Day/ }).click();
  else await page.keyboard.press('Enter');
  await pickDay(page, mon);
  await page.getByRole('button', { name: /^People/ }).click();
  await page.getByRole('button', { name: 'One child more' }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('#e-ages')).toBeVisible(); // the age is asked before going on
  await page.getByLabel('Age of child 1').selectOption('8');
  await page.getByRole('button', { name: 'Done' }).click();

  await page.getByRole('button', { name: 'See tickets' }).click();
  await expect(page.locator('#h-list')).toHaveText(new RegExp(`3 places open on ${short(mon)}`));
  await page.getByRole('group', { name: 'Kind of place' }).getByRole('button', { name: 'Everything' }).click();
  await expect(page.locator('.hc.shut')).toHaveCount(2); // closed on Mondays

  await page.getByRole('link', { name: 'Choose tickets for Ateshgah' }).first().click();
  await page.getByRole('radio', { name: /^Ateshgah and Yanardag/ }).check();
  await expect(page.locator('.tot11')).toHaveText(/50 AZN/);
  await page.getByRole('button', { name: 'Another day' }).click();
  await page.getByRole('button', { name: long(tue), exact: true }).click();
  await page.getByRole('button', { name: 'Book', exact: true }).click();
  await expect(page.locator('#details')).toBeVisible();

  await page.getByRole('link', { name: 'Add another place' }).click();
  await page.getByRole('link', { name: 'Choose tickets for Evening bay cruise' }).click();
  await page.getByRole('button', { name: 'Choose a time' }).click();
  await expect(page.locator('#e-book')).toBeVisible(); // the boat needs a time
  await page.getByRole('radio', { name: /^18:00/ }).check();
  await page.getByRole('button', { name: 'Book', exact: true }).click();

  await page.getByRole('button', { name: /^Pay / }).click();
  expect(await page.locator('.fv-error:visible').count()).toBeGreaterThanOrEqual(3);
  await page.getByLabel('Your name').fill('Anna Weber');
  await page.getByLabel('Email for the tickets').fill('anna@example.com');
  await page.getByLabel(/^Phone/).fill('+49 151 2345678');
  await page.getByRole('button', { name: 'Pay 112 AZN' }).click();
  await page.getByRole('button', { name: 'The payment fails' }).click();
  await page.getByRole('button', { name: 'The payment goes through' }).click();
  await expect(page.locator('#booked')).toHaveText(/Ateshgah Fire Temple and Yanardag/);
  await expect(page.locator('#booked')).toHaveText(/18:00/);
  await expect(page.locator('#booked .tk')).toHaveCount(2);
  // booked for real: the codes come from the server, not the design's samples
  await expect(page.locator('#booked .tk').first()).toHaveText(/Test booking RT-/);
  const codes = await page.locator('#booked .tk .r b').allTextContents();
  for (const c of codes) expect(c).toMatch(/^[2-9A-HJ-NP-Z]{6}$/);
  const mine = await page.request.get('/api/v1/tickets/orders');
  const orders = (await mine.json()).orders;
  expect(orders.map((o: { status: string }) => o.status).sort()).toEqual(['cancelled', 'paid']); // the failed try let its seats go
  expect(orders.find((o: { status: string }) => o.status === 'paid')).toMatchObject({ total: 112, name: 'Anna Weber' });
  w.check();
});

test('ticket addresses: search in the address, a closed day moves on, place links', async ({ page, request }) => {
  const mon = nextMonday(),
    tue = new Date(mon.getTime() + 864e5);
  await page.goto(`/baku/tickets?day=${iso(mon)}&adults=1&kind=museum`);
  await expect(page.locator('#h-list')).toHaveText(new RegExp(`open on ${short(mon)}`));
  await page.goto(`/baku/tickets#ticket-carpet-museum--${iso(mon)}`);
  const day = tue.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
  await expect(page.getByRole('button', { name: day })).toHaveAttribute('aria-pressed', 'true');

  // the Baku page links to /baku/tickets/<place>: a plain link leads to that place
  const r = await request.get('/baku/tickets/maiden-tower', { maxRedirects: 0 });
  expect(r.status()).toBe(308);
  expect(r.headers()['location']).toBe('/baku/tickets#ticket-maiden-tower');
  expect((await request.get('/baku/tickets/nowhere', { maxRedirects: 0 })).status()).toBe(404);
});
