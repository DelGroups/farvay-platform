import { expect, test } from '@playwright/test';
import { at, watch, ownAddress } from './helpers';

ownAddress(test, 4);

// On the transfer page, a return trip with a stop is a real booking now (ADR 0024): the company prices the whole trip,
// and what the page shows is what is paid.
test('a return trip with a stop is booked and paid for real', async ({ page }, info) => {
  const w = watch(page);
  const mail = `shape-${info.project.name}@example.com`;
  const bt = (n: string | RegExp, o: { exact?: boolean } = {}) => page.getByRole('button', { name: n, ...o });
  const ln = (n: string | RegExp) => page.getByRole('link', { name: n });
  const tr = page.locator('#transfer');

  await page.goto('/baku/transfers#transfer--gyd--city-centre--sedan');
  await tr.getByLabel('To', { exact: true }).fill('Fairmont Baku');
  await tr.getByLabel('Pickup', { exact: true }).fill('2027-02-06T09:30');
  await page.locator('#addstop').click();
  await page.getByRole('combobox', { name: 'Stop 1' }).fill('Old City');
  await page.getByRole('switch', { name: 'Take me back too' }).check();
  await page.getByLabel('Return pickup').fill('2027-02-09T18:00');

  await bt('Get offers').click();
  await at(page, '#request');
  for (let i = 0; i < 2; i++) await page.locator('#request').getByRole('button', { name: 'One large bag more', exact: true }).click();
  await bt('Send to drivers').click();
  await page.getByLabel('Email', { exact: true }).fill(mail);
  const sent = page.waitForResponse((r) => r.url().includes('/send-verification-otp'));
  await bt('Send to drivers').click();
  await sent; // the code exists before it is typed
  await page.getByLabel('6 digit code').fill('123456');
  await bt('Confirm and send to drivers').click();
  await at(page, '#offers');
  await ln('Caspian Line').waitFor({ timeout: 8000 });


  await ln('Caspian Line').click();
  await ln(/^Choose for/).click();
  await at(page, '#review');
  const shown = Number((await page.locator('#review .tot').innerText()).match(/(\d+) AZN/)![1]);
  await ln('Continue').click();
  await at(page, '#details');
  await page.getByLabel('Name on the driver’s sign').fill('Alex Morgan');
  await page.getByLabel('Phone, with country code').fill('+44 7700 900123');
  await bt(/^Pay \d+ AZN/).click();
  await at(page, '#pay');
  await bt('The payment goes through').click();
  await at(page, '#booked');

  const [b] = (await (await page.request.get('/api/v1/bookings')).json()).bookings;
  expect(b).toMatchObject({ status: 'paid', total: shown });
  w.check();
});
