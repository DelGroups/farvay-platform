import { expect, test, type APIRequestContext } from '@playwright/test';
import { watch } from './helpers';

// Ride day on the pages: the sample company gives a paid booking to Elvin and the Camry on the partner panel, the driver's
// page moves the ride on with the traveller's 4-digit code, and the traveller's trip page shows the real driver and code.
const key = () => `rd-${Math.random().toString(36).slice(2)}-${Date.now()}`;
test.skip(({ isMobile }) => isMobile, 'one size is enough: the panel and trip page are checked at both sizes elsewhere');
test.use({ extraHTTPHeaders: { 'x-forwarded-for': '198.51.100.60' } });

async function signIn(r: APIRequestContext, email: string) {
  await r.post('/api/auth/email-otp/send-verification-otp', { data: { email, type: 'sign-in' } });
  expect((await r.post('/api/auth/sign-in/email-otp', { data: { email, otp: '123456' } })).status()).toBe(200);
}

test('the company gives the ride to a driver, the driver boards the traveller with their code, the traveller follows it', async ({ browser, baseURL }) => {
  // The traveller books and pays a comfort sedan through the API, in a browser of their own.
  const tc = await browser.newContext({ baseURL, extraHTTPHeaders: { 'x-forwarded-for': '198.51.100.61' } });
  const tr = tc.request;
  await signIn(tr, `rider-rd-${Date.now()}@example.com`);
  const pickupAt = new Date(Date.now() + 3 * 864e5).toISOString();
  const { request: req } = await (
    await tr.post('/api/v1/transfers/requests', { headers: { 'Idempotency-Key': key() }, data: { from: 'Baku airport', to: 'City centre', pickupAt, car: 'sedan', level: 'comfort', people: 2 } })
  ).json();

  // The company prices it; the traveller holds and pays.
  const pc = await browser.newContext({ baseURL, extraHTTPHeaders: { 'x-forwarded-for': '198.51.100.62' }, permissions: ['geolocation'], geolocation: { latitude: 40.4093, longitude: 49.8671, accuracy: 15 } });
  const page = await pc.newPage();
  const w = watch(page);
  await page.goto('/partner#signin');
  await page.locator('#i-who').fill('laptop@demo-partner.example');
  await page.locator('#f-in button[type=submit]').click();
  await page.locator('#i-code').pressSequentially('123456');
  await expect.poll(() => page.evaluate(() => document.body.dataset.v), { timeout: 10000 }).toBe('today');
  const { offer } = await (await page.request.post(`/api/v1/partner/requests/${req.id}/offers`, { headers: { 'Idempotency-Key': key() }, data: { total: 30, carModel: 'Toyota Camry', carYear: 2022 } })).json();
  const { booking } = await (await tr.post(`/api/v1/transfers/offers/${offer.id}/hold`, { headers: { 'Idempotency-Key': key() }, data: { passengerName: 'Ride Day', passengerPhone: '+994 50 555 01 01' } })).json();
  const { continueUrl } = await (await tr.post(`/api/v1/bookings/${booking.id}/payment`, { headers: { 'Idempotency-Key': key() } })).json();
  await tr.post(continueUrl, { form: { outcome: 'succeeded' }, maxRedirects: 0 });

  // The panel: the booking needs a driver; Elvin and the Camry get it.
  await page.goto(`/partner#booking-${booking.id}`);
  await page.reload();
  await expect(page.locator('#f-as')).toBeVisible();
  await page.locator('#f-as input[name=as][value=elvin]').check();
  await page.locator('#f-as button[type=submit]').click();
  await expect(page.locator('#toasts')).toContainText('has the ride on their phone');
  // The booking's history comes from the server's events.
  await page.reload();
  await expect(page.locator('#main')).toContainText('Given to a driver and car');
  await expect(page.locator('#main')).toContainText('Paid by the traveller to Ride2Room');
  // The bell's "Earlier today" comes from the same events: the payment made today is there, with its booking.
  await page.locator('#be3').click();
  await expect(page.locator('#bp3')).toContainText('Earlier today');
  await expect(page.locator('#bp3')).toContainText('Paid by the traveller to Ride2Room');
  await page.locator('#be3').click();
  await expect.poll(async () => (await (await tr.get(`/api/v1/bookings/${booking.id}`)).json()).ride?.step ?? null, { timeout: 10000 }).toBe('assigned');

  // The traveller's trip page shows the real driver, car, plate and code.
  const seen = (await (await tr.get(`/api/v1/bookings/${booking.id}`)).json()).ride;
  expect(seen).toMatchObject({ step: 'assigned', driver: 'Elvin', car: { plate: '99-CD-518' } });
  const tp = await tc.newPage();
  await tp.goto('/baku/transfers');
  await tp.evaluate((id) => sessionStorage.setItem('farvay-live', JSON.stringify({ booking: id })), booking.id);
  await tp.goto('/baku/transfers#live');
  await expect(tp.locator('#live [data-t=livetitle]')).toHaveText('Elvin will pick you up');
  await expect(tp.locator('#live .plate')).toHaveText('99-CD-518');
  await expect(tp.locator('#pin26 [data-t=pin]')).toHaveText(seen.pin);

  // The driver's page: on my way, I am here, the code, on board, arrived.
  await page.goto(`/partner#job-${booking.id}`);
  await page.locator('[data-j="1"]').click();
  await expect(page.locator('[data-j="2"]')).toBeVisible();
  // On the way, the driver's phone shares where it is, and the traveller sees how far away the driver is.
  await expect(page.locator('#where-note')).toContainText('the traveller sees how far away you are');
  await expect.poll(async () => (await (await tr.get(`/api/v1/bookings/${booking.id}`)).json()).ride.driverAt?.kmAway ?? null, { timeout: 15000 }).toBeGreaterThan(10);
  await tp.reload();
  await expect(tp.locator('#live [data-t=livesub]')).toContainText('km away in a straight line');
  await page.locator('[data-j="2"]').click();
  await expect(page.locator('#f-pin')).not.toContainText('4817');
  await page.locator('#i-pin').fill(seen.pin === '0000' ? '1111' : '0000');
  await page.locator('#f-pin button[type=submit]').click();
  await expect(page.locator('#e-pin')).toContainText('not the code');
  await page.locator('#i-pin').fill(seen.pin);
  await page.locator('#f-pin button[type=submit]').click();
  await expect(page.locator('[data-j="4"]')).toBeVisible();
  await tp.reload();
  await expect(tp.locator('#live [data-t=livetitle]')).toHaveText('On the way to City centre');
  await expect(tp.locator('#pin26')).toBeHidden();
  await page.locator('[data-j="4"]').click();
  await expect.poll(async () => (await (await tr.get(`/api/v1/bookings/${booking.id}`)).json()).booking.status).toBe('completed');

  // The traveller rates the finished ride (the tip and photos are not shown on a real ride); the company reads and answers it.
  await tp.goto('/baku/transfers#rate');
  await expect(tp.locator('#rate [data-t="d.name"]')).toContainText('Elvin');
  await expect(tp.locator('#tip28')).toBeHidden();
  await tp.locator('#stars28 input[value="5"]').check({ force: true });
  await tp.locator('#tags28 input[data-tag="On time"]').check({ force: true });
  await tp.locator('#r-say').fill('Elvin was right on time.');
  await tp.locator('[data-act=rated]').click();
  await expect(tp.locator('#h-thanks')).toBeVisible();
  const mine = (await (await tr.get(`/api/v1/bookings/${booking.id}/review`)).json()).review;
  expect(mine).toMatchObject({ stars: 5, tags: ['On time'], text: 'Elvin was right on time.' });
  await page.goto('/partner#reviews');
  await page.reload();
  await expect(page.locator('main')).toContainText('Elvin was right on time.');
  await page.locator('[data-rep]').first().click();
  await page.locator('#n-rep').fill('Thank you for riding with us!');
  await page.getByRole('button', { name: 'Put it under the review' }).click();
  await expect(page.locator('main')).toContainText('Your answer: Thank you for riding with us!');

  // The owner's money page counts the finished ride; no payouts until real card payments are on.
  await page.goto('/partner#money');
  await page.reload();
  await expect(page.locator('main')).toContainText('Driven, on hold');
  await expect(page.locator('main')).toContainText('30 AZN1 ride');
  // Nothing is paid out before real card payments: every weekly bar is 0.
  await expect(page.locator('main')).not.toContainText('30AZN, Today');
  // The one wrong code above is expected to be refused (422); nothing else may fail.
  expect(w.problems.filter((x) => !/422 .*\/ride\/step|status of 422/.test(x))).toEqual([]);
  await tc.close();
  await pc.close();
});
