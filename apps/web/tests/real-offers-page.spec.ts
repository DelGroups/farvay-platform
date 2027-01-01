import { expect, test } from '@playwright/test';
import { at, watch } from './helpers';

// The offers list shows the offers companies really sent (ADR 0028): a company outside the page's sample list prices
// the request through the partner API, its offer appears on the page with honest words, and booking it is real.
test('a company’s real offer shows on the page and is booked', async ({ page, playwright, baseURL }, info) => {
  // Its own caller address, so its sign-in does not count against other page tests' sign-in limit.
  await page.setExtraHTTPHeaders({ 'x-forwarded-for': info.project.name === 'laptop' ? '198.18.3.1' : '198.18.3.2' });
  const w = watch(page);
  const mail = `real-offer-${info.project.name}@example.com`;
  const bt = (n: string | RegExp, o: { exact?: boolean } = {}) => page.getByRole('button', { name: n, ...o });
  const ln = (n: string | RegExp) => page.getByRole('link', { name: n });
  const tr = page.locator('#transfer');

  await page.goto('/baku/transfers#transfer--gyd--city-centre--sedan');
  await tr.getByLabel('To', { exact: true }).fill('Fairmont Baku');
  await tr.getByLabel('Pickup', { exact: true }).fill('2027-02-13T09:30');
  await bt('Get offers').click();
  await at(page, '#request');
  for (let i = 0; i < 2; i++) await page.locator('#request').getByRole('button', { name: 'One large bag more', exact: true }).click();
  await bt('Send to drivers').click();
  await page.getByLabel('Email', { exact: true }).fill(mail);
  const sent = page.waitForResponse((r) => r.url().includes('/send-verification-otp'));
  await bt('Send to drivers').click();
  await sent;
  await page.getByLabel('6 digit code').fill('123456');
  await bt('Confirm and send to drivers').click();
  await at(page, '#offers');
  await ln('Caspian Line').waitFor({ timeout: 8000 });

  // The company sees the request and prices it.
  const request = await page.evaluate(() => JSON.parse(sessionStorage.getItem('farvay-live') || '{}').request as string);
  expect(request).toBeTruthy();
  // The same request opens again from its own address in a new tab (the trip planner and My trips link there, ADR 0031).
  const again = await page.context().newPage();
  await again.setExtraHTTPHeaders({ 'x-forwarded-for': info.project.name === 'laptop' ? '198.18.3.1' : '198.18.3.2' });
  await again.goto(`/baku/transfers?request=${request}`);
  await expect(again).toHaveURL(/#offers$/);
  await again.getByRole('link', { name: 'Caspian Line' }).waitFor({ timeout: 8000 });
  await again.close();
  const ip = info.project.name === 'laptop' ? '198.18.3.11' : '198.18.3.12';
  const company = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { 'x-forwarded-for': ip, origin: baseURL! } });
  // The laptop and phone runs sign in as the same sample company at once: one code can be used up by the other run.
  await expect
    .poll(async () => {
      await company.post('/api/auth/email-otp/send-verification-otp', { data: { email: 'owner@demo-partner.example', type: 'sign-in' } });
      return (await company.post('/api/auth/sign-in/email-otp', { data: { email: 'owner@demo-partner.example', otp: '123456' } })).status();
    }, { intervals: [500, 1000, 2000] })
    .toBe(200);
  const offer = await company.post(`/api/v1/partner/requests/${request}/offers`, {
    headers: { 'Idempotency-Key': `real-offer-${request}` },
    data: { total: 24, carModel: 'Toyota Camry <i>new</i>', carYear: 2023, luggageChecked: true }, // company text is never markup
  });
  expect(offer.status(), await offer.text()).toBe(201);

  // A listed, checked car (ADR 0048): the server's photo links stand in here, as the test company's car is not checked.
  const pic = await (await page.request.get('/assets/transfers/p/out-corolla.avif')).body();
  await page.route('**/api/v1/transfers/offers/*/photos/*', (r) => r.fulfill({ body: pic, contentType: 'image/avif' }));
  await page.route(`**/api/v1/transfers/requests/${request}/offers`, async (r) => {
    const res = await r.fetch();
    const j = await res.json();
    for (const o of j.offers)
      if (o.company.name === 'Demo Transfers (sample)')
        o.car.photos = ['Front corner', 'Back corner'].map((name, i) => ({ name, url: `/api/v1/transfers/offers/${o.id}/photos/p${i}`, width: 900, height: 675 }));
    await r.fulfill({ response: res, json: j });
  });

  // It appears in the list beside the sample companies, with no sample story.
  await ln('Demo Transfers (sample)').waitFor({ timeout: 8000 });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/\d offers for you/);
  await expect(page.locator('#ofs [data-o=demo_partner]')).toContainText('Toyota Camry');
  await expect(page.locator('main i', { hasText: 'new' })).toHaveCount(0);
  await ln('Demo Transfers (sample)').click();
  await at(page, '#offer-demo_partner');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Demo Transfers (sample)');
  await expect(page.locator('#offer [data-t="o.nums"]')).toHaveText('New on Ride2Room');
  // Its real reviews, or none yet; never the design's sample reviews (other tests may have reviewed this company).
  await expect(page.locator('#rev18')).not.toContainText('sample review');
  await expect(page.locator('#rev18')).toHaveText(/No reviews yet|Traveller, /);
  await expect(page.locator('#offer')).not.toContainText('On time in 98');
  // Its own photos, not the sample car's.
  await expect(page.locator('#out18 img').first()).toHaveAttribute('src', /\/api\/v1\/transfers\/offers\/.+\/photos\/p0$/);
  await expect(page.locator('#out18')).toContainText('Front corner');

  await ln('Choose for 24 AZN').click();
  await at(page, '#review');
  await expect(page.locator('#review .tot')).toHaveText(/24 AZN/);
  await ln('Continue').click();
  await at(page, '#details');
  await page.getByLabel('Name on the driver’s sign').fill('Alex Morgan');
  await page.getByLabel('Phone, with country code').fill('+44 7700 900123');
  await bt('Pay 24 AZN').click();
  await at(page, '#pay');
  await bt('The payment goes through').click();
  await at(page, '#booked');

  const [b] = (await (await page.request.get('/api/v1/bookings')).json()).bookings;
  expect(b).toMatchObject({ status: 'paid', total: 24 });
  const won = (await (await company.get('/api/v1/partner/bookings')).json()).bookings;
  expect(won.some((x: { ref: string }) => x.ref === b.ref)).toBe(true);
  await company.dispose();
  w.check();
});
