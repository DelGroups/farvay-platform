import { expect, test } from '@playwright/test';
import { watch } from './helpers';

// An AI agent's run through the hotel pages. Ported from the approved design's own agent test.
test('an agent asks hotels for a better price and books', async ({ page, isMobile }) => {
  const w = watch(page);
  page.setDefaultTimeout(8000);
  await page.goto('/baku/hotels#hotels');
  await page.getByRole('combobox', { name: 'Where' }).click();
  await page.getByRole('option', { name: /^Seafront/ }).click();
  if (!isMobile) await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /^Dates/ }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: /^Guests/ }).click();
  await page.getByRole('button', { name: 'One child more' }).click();
  await page.getByLabel('Age of child 1').selectOption('6');
  await page.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: 'Search', exact: true }).click();

  if (isMobile) await page.getByRole('button', { name: /^Filters/ }).click();
  await page.getByRole('checkbox', { name: /Free cancellation/ }).check();
  if (isMobile) await page.getByRole('button', { name: /^Show \d/ }).click();
  await page.getByRole('link', { name: 'See rooms at Harbour Light Hotel' }).click();
  await page.locator('#s-rooms').scrollIntoViewIfNeeded();

  await page.evaluate(() => scrollTo(0, 0));
  await page.getByRole('link', { name: /Seafront/ }).first().click();
  await page.getByRole('button', { name: /^Ask for a better price/ }).click();
  await page.locator('#a-mail').fill('anna@example.com');
  await page.getByRole('button', { name: /^Ask (\d+ hotels|this hotel$)/ }).click();
  await page.getByRole('button', { name: /^Book / }).first().click({ timeout: 15000 });

  await page.locator('#f21 button[type=submit]').click();
  await page.locator('#d-name').fill('Anna Weber');
  await page.locator('#d-mail').fill('anna@example.com');
  await page.locator('#d-phone').fill('+49 151 2345678');
  await page.locator('#f21 button[type=submit]').click();
  await page.locator('[data-act=paid]').click();
  await expect(page.locator('#booked')).toHaveText(/Booked/);
  await expect.poll(() => page.evaluate(() => document.body.dataset.v), { timeout: 15000 }).toBe('booked');
  // the booking is real: a guest account holds it, at the lower price, confirmed at once
  const [b] = (await (await page.request.get('/api/v1/hotels/bookings')).json()).bookings;
  expect(b).toMatchObject({ status: 'confirmed', rate: 'offer', guestName: 'Anna Weber' });
  w.check();
});

test('a search from an address opens the results', async ({ page }) => {
  await page.goto('/baku/hotels?checkin=2027-03-05&checkout=2027-03-07&adults=2&area=old-city');
  await expect(page.locator('#h-results')).toHaveText(/Old City: 4 hotels/);
  // Del (2027-01-01): compare hotels side by side before choosing (ADR 0045).
  const boxes = page.locator('#results [data-l="list"] [data-cmp-h]');
  await boxes.nth(0).check();
  await expect(page.locator('#cmp10')).toContainText('one more hotel');
  await boxes.nth(1).check();
  await expect(page.locator('#cmp10 table th[scope=col]')).toHaveCount(2);
  await expect(page.locator('#cmp10 table')).toContainText('Guests say');
  await page.locator('#cmp10').getByRole('button', { name: 'Clear the comparison' }).click();
  await expect(page.locator('#cmp10 table')).toHaveCount(0);
});

test('reserve a room at the shown price', async ({ page }) => {
  await page.goto('/baku/hotels#hotel-lantern');
  await page.getByRole('button', { name: /^Reserve Twin room, breakfast included/ }).click();
  await expect.poll(() => page.evaluate(() => document.body.dataset.v)).toBe('details');
});

test('a hotel that confirms within 30 minutes, paid at the hotel', async ({ page }) => {
  const w = watch(page);
  await page.goto('/baku/hotels#hotel-lantern--x--2027-03-05--2027-03-07--2');
  await page.getByRole('button', { name: /^Reserve Double room, breakfast included/ }).click();
  await page.getByRole('radio', { name: /^Pay at the hotel/ }).check();
  await page.locator('#d-name').fill('Anna Weber');
  await page.locator('#d-mail').fill('anna@example.com');
  await page.locator('#d-phone').fill('+49 151 2345678');
  await page.getByRole('button', { name: 'Ask for this room' }).click();
  await page.getByRole('button', { name: 'The card is fine' }).click();
  await page.getByRole('button', { name: 'The hotel has no room' }).click();
  await expect(page.locator('#no-room')).toHaveText(/has no room/);
  await expect.poll(() => page.evaluate(() => document.body.dataset.v)).toBe('no-room');
  const api = async () => (await (await page.request.get('/api/v1/hotels/bookings')).json()).bookings;
  expect((await api())[0]).toMatchObject({ status: 'declined', payAtHotel: true });

  // the traveller tries the same room again, and this time the hotel says yes
  await page.goto('/baku/hotels#hotel-lantern--x--2027-03-05--2027-03-07--2');
  await page.getByRole('button', { name: /^Reserve Double room, breakfast included/ }).click();
  await page.getByRole('radio', { name: /^Pay at the hotel/ }).check();
  await page.getByRole('button', { name: 'Ask for this room' }).click();
  await page.getByRole('button', { name: 'The card is fine' }).click();
  await page.getByRole('button', { name: 'The hotel says yes' }).click();
  // on a phone the price summary is folded, so read the text, not what is on screen
  await expect(page.locator('#booked')).toHaveText(/To pay at the hotel\s*330 AZN/);
  await expect.poll(() => page.evaluate(() => document.body.dataset.v)).toBe('booked');
  expect((await api())[0]).toMatchObject({ status: 'confirmed', toPayAtHotel: 330, payAtHotel: true });
  w.check();
});

test('a stay with the airport car asks for the flight and books the car with the room', async ({ page }) => {
  const w = watch(page);
  await page.goto('/baku/hotels#hotel-fountain--x--2027-03-05--2027-03-07--2');
  await page.getByRole('button', { name: /^Reserve Double room/ }).first().click();
  await expect(page.getByLabel('Flight number')).toBeHidden();
  await page.getByRole('switch', { name: /Bring me from the airport/ }).check();
  await page.locator('#d-name').fill('Anna Weber');
  await page.locator('#d-mail').fill('anna@example.com');
  await page.locator('#d-phone').fill('+49 151 2345678');
  await page.locator('#f21 button[type=submit]').click();
  // no flight yet: the page asks for it and stays on the details
  await expect(page.locator('#e-flight')).toHaveText(/flight number/);
  expect(await page.evaluate(() => document.body.dataset.v)).toBe('details');
  await page.getByLabel('Flight number').fill('J2 8');
  await page.getByRole('button', { name: 'One large bag more' }).click();
  await page.getByRole('button', { name: 'One cabin bag more' }).click();
  await page.locator('#f21 button[type=submit]').click();
  await page.locator('[data-act=paid]').click();
  await expect.poll(() => page.evaluate(() => document.body.dataset.v), { timeout: 15000 }).toBe('booked');
  const [b] = (await (await page.request.get('/api/v1/hotels/bookings')).json()).bookings;
  expect(b).toMatchObject({ status: 'confirmed', airportCar: { car: 'sedan', total: 28, flight: 'J28', luggage: { cabin: 1, medium: 0, large: 1, xl: 0 } } });
  expect(b.airportCar.rideBookingId).toBeTruthy();
  w.check();
});
