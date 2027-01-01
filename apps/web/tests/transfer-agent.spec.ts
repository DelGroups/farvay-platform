import { expect, test } from '@playwright/test';
import { at, watch, ownAddress } from './helpers';

ownAddress(test, 3);

// An AI agent's run through the whole transfer path, using only roles and visible names
// (no CSS tricks, motion off). Ported from the approved design's own agent test.
test('an agent books, changes and cancels a transfer', async ({ page }, info) => {
  const mail = `sample-${info.project.name}@example.com`; // one account per test run
  const w = watch(page);
  const bt = (n: string | RegExp, o: { exact?: boolean } = {}) => page.getByRole('button', { name: n, ...o });
  const ln = (n: string | RegExp) => page.getByRole('link', { name: n });
  const tr = page.locator('#transfer');

  await page.goto('/baku/transfers#transfer--gyd--city-centre--sedan');
  await expect(page.locator('#transfer .say1')).toHaveText(/23 km, about 30 min[\s\S]*28 AZN/);

  // a missing field gets a clear message
  await page.getByLabel('To', { exact: true }).first().fill('');
  await bt('Get offers').click();
  await expect(page.getByRole('alert').first()).toHaveText(/where you are going/);

  await tr.getByLabel('To', { exact: true }).fill('Fairmont Baku');
  await tr.getByLabel('Pickup', { exact: true }).fill('2027-02-06T09:30');
  // A sedan has a published maximum: above it the page says so (and the server refuses it too).
  for (let i = 0; i < 3; i++) await tr.getByRole('button', { name: 'One person more' }).click();
  await expect(page.locator('#sug9:visible, #limp:visible')).toHaveText(/up to 4 people/);
  for (let i = 0; i < 3; i++) await tr.getByRole('button', { name: 'One person less' }).click();

  await bt('Get offers').click();
  await at(page, '#request');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Is everything right?');

  // Luggage by size is part of every request; drivers see it before they price.
  for (let i = 0; i < 2; i++) await page.locator('#request').getByRole('button', { name: 'One large bag more', exact: true }).click();
  await bt('Edit car').click();
  for (const [t, l, x] of [
    ['SUV', 'Premium', 'Premium SUV'],
    ['Sedan', 'Economy', 'Economy sedan'],
  ] as const) {
    await page.locator('#e-car').getByRole('radio', { name: new RegExp(t) }).check();
    await page.locator('#e-car').getByRole('radio', { name: new RegExp('^' + l) }).check();
    await expect(page.locator('[data-t=carline]')).toHaveText(new RegExp(x));
  }
  await bt('Edit travellers').click();
  await page.locator('#e-folk').getByRole('button', { name: 'One booster more' }).click();
  await expect(page.locator('#sheet14 [data-t=folk]')).toHaveText(/1 child seat/);
  await bt('Edit extras').click();
  await page.locator('#request').getByLabel('Flight number').fill('tk 336');

  await bt('Send to drivers').click();
  await expect(page.locator('#m14')).toHaveText(/email/);
  await page.getByLabel('Email', { exact: true }).fill(mail);
  await bt('Send to drivers').click();
  await page.getByLabel('6 digit code').fill('654321');
  await bt('Confirm and send to drivers').click();
  await expect(page.locator('#m14')).toHaveText(/code is not right/); // a wrong code is refused by the server
  await page.getByLabel('6 digit code').fill('123456');
  await bt('Confirm and send to drivers').click();
  await at(page, '#offers');

  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Asking drivers/);
  await ln('Caspian Line').waitFor({ timeout: 6000 });
  await ln('Nizami Cars').waitFor({ timeout: 15000 });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/4 offers/);
  await page.getByLabel('Sort by').selectOption('Lowest price');
  await expect(page.locator('#ofs li').first()).toHaveText(/Baku Comfort/);

  await page.getByLabel('Compare Caspian Line').check();
  await page.getByLabel('Compare Baku Comfort').check();
  await ln('Compare 2').click();
  await at(page, '#compare');
  await ln('See the offer from Caspian Line').click();
  await at(page, '#offer-caspian');
  await ln('Choose for 26 AZN').click();
  await at(page, '#review');
  await expect(page.locator('#review .tot')).toHaveText(/26 AZN/);

  await ln('Continue').click();
  await at(page, '#details');
  await expect(page.getByLabel('Flight number, if you have it')).toHaveValue('tk 336');
  await expect(page.getByLabel('Email for the voucher')).toHaveValue(mail);
  await bt('Pay 26 AZN').click();
  await expect(page.locator('#e-name')).toHaveText(/name/);
  await page.getByLabel('Name on the driver’s sign').fill('Alex Morgan');
  await page.getByLabel('Phone, with country code').fill('+44 7700 900123');

  // back and forward keep what was typed
  await page.goBack();
  await at(page, '#review');
  await page.goForward();
  await at(page, '#details');
  await expect(page.getByLabel('Name on the driver’s sign')).toHaveValue('Alex Morgan');

  await bt('Pay 26 AZN').click();
  await at(page, '#pay');
  await ln('The payment fails').click();
  await at(page, '#payment-failed');
  await ln('Try again').click();
  await bt('The payment goes through').click();
  await at(page, '#booked');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Alex/);
  // the booking is real: the same account sees it, paid, through the API
  const api = async () => (await (await page.request.get('/api/v1/bookings')).json()).bookings;
  const [b] = await api();
  expect(b).toMatchObject({ status: 'paid', total: 26, currency: 'AZN', passengerName: 'Alex Morgan' });

  await ln('See my booking').click();
  await at(page, '#booking');
  await bt('Change').last().click();
  await page.getByLabel('New pickup, Baku time').fill('2027-02-06T10:30');
  await bt('Ask for this time').click();
  await expect(page.locator('#booking .sub').first()).toHaveText(/10:30/);

  await ln('Follow the driver').click();
  await at(page, '#live-pickup');
  await page.locator('#live').getByText('4827').waitFor();

  await page.goBack();
  await at(page, '#booking');
  await bt('Cancel', { exact: true }).click();
  await bt('Cancel, get 26 AZN back').click();
  await at(page, '#trips-cancelled');
  await expect(page.locator('#tab24')).toHaveText(/Cancelled by you, 26 AZN/);
  expect((await api())[0]).toMatchObject({ id: b.id, status: 'cancelled' });
  // the wrong code above was refused with a 400 on purpose
  const refused = w.problems.filter((p) => /sign-in\/email-otp|status of 400/.test(p));
  expect(refused.length).toBeLessThanOrEqual(2);
  w.problems.splice(0, w.problems.length, ...w.problems.filter((p) => !refused.includes(p)));
  w.check();
});

test('fixed price: book a van straight away', async ({ page }) => {
  const w = watch(page);
  await page.goto('/baku/transfers#transfer');
  const tr = page.locator('#transfer');
  await tr.getByRole('radio', { name: 'Van' }).check();
  await tr.getByRole('radio', { name: /Premium/ }).check();
  await expect(page.locator('#lvt9')).toHaveText(/79 AZN/);
  await tr.getByRole('radio', { name: /Economy/ }).check();
  await page.getByRole('link', { name: /Book now for/ }).click();
  await at(page, '#review-now');
  await expect(page.locator('#review .tot')).toHaveText(/45 AZN/);
  w.check();
});

test('no offers: accept a bigger car', async ({ page }) => {
  await page.goto('/baku/transfers#offers-none');
  await page.getByRole('button', { name: /Accept a bigger car/ }).click();
  await at(page, '#offers');
});
