import { expect, test } from '@playwright/test';
import { watch } from './helpers';

// The approved car rental pages on the site (issue 119), still on their own sample companies: an agent goes the whole
// way by roles and names only, as the design's own run does, and the page says on the way that nothing is booked yet.
const SOON = 'Car rental opens soon. The companies, cars and prices here are samples, and nothing is booked or charged yet.';

test('the rental page is served whole, says it is not open yet and stays out of search', async ({ request }) => {
  const res = await request.get('/baku/rent');
  expect(res.status()).toBe(200);
  const html = await res.text();
  expect(html).toContain('<meta name="robots" content="noindex">');
  expect(html).toContain('"serviceType": "Car rental"');
  expect(html).toContain(SOON);
  expect(html).not.toContain('Farvay');
  expect(html).toMatch(/from <span class="az" data-azn="32">32 AZN<\/span> a day/);
  const md = await request.get('/baku/rent.md');
  expect(md.status()).toBe(200);
  const text = await md.text();
  expect(text).toMatch(/^# Car rental in Baku\n\n> \*\*Not open yet\.\*\* Car rental opens soon\./);
  expect(text).toContain(SOON);
  // The design files are drawn as "Farvay"; served, they carry the brand (ADR 0013).
  expect(text).not.toContain('Farvay');
  expect(md.headers()['x-robots-tag']).toBe('noindex');
});

test('an agent asks, compares, chooses one of a company’s cars and reaches the hand-over check', async ({ page }) => {
  const w = watch(page);
  await page.goto('/baku/rent');
  await expect(page.getByRole('navigation', { name: 'Pages of this design, for review only' })).toBeHidden();
  await expect(page.getByText(SOON).first()).toBeVisible();
  await page.getByLabel('Pick-up and return').selectOption('airport');
  await page.getByRole('button', { name: 'One day more' }).click();
  await expect(page.getByRole('group', { name: 'How many days' }).locator('output')).toHaveText(/6\s*days/);
  await page.getByRole('button', { name: 'One day less' }).click();
  await page.getByRole('link', { name: /Ask for a van: Economy van/ }).click();
  await expect(page.getByRole('checkbox', { name: 'Van' })).toBeChecked();
  await page.getByRole('checkbox', { name: 'Sedan' }).check({ force: true });
  await page.getByRole('checkbox', { name: 'SUV' }).check({ force: true });
  await page.getByRole('button', { name: 'Get offers' }).click();
  await expect(page.getByRole('heading', { name: 'A few details for a true price' })).toBeVisible();
  await page.getByRole('button', { name: 'Send to rental companies' }).click();
  await expect(page.getByText('Enter the country that issued the driving licence')).toBeVisible();
  await page.getByLabel('Licence from').fill('Germany');
  await page.getByRole('button', { name: 'One child seat more' }).click();
  await page.getByRole('button', { name: 'Send to rental companies' }).click();
  await expect(page.getByRole('heading', { name: /6 cars from 3 companies/ })).toBeVisible();
  await page.getByRole('radio', { name: 'All cars' }).check({ force: true });
  await expect(page.getByRole('list', { name: 'All cars' }).getByRole('listitem')).toHaveCount(6);
  await page.getByRole('radio', { name: 'By company' }).check({ force: true });
  await page.getByRole('checkbox', { name: 'Compare Toyota Camry from Khazar Rent' }).check();
  await page.getByRole('checkbox', { name: 'Compare Honda Civic from Gobustan Cars' }).check();
  await page.getByRole('link', { name: 'Compare 2' }).click();
  await expect(page.getByRole('heading', { name: 'Side by side' })).toBeVisible();
  await expect(page.getByRole('columnheader')).toHaveCount(2);
  await page.getByRole('link', { name: 'See the Toyota Camry from Khazar Rent' }).click();
  await expect(page.getByRole('heading', { name: 'Khazar Rent', level: 1 })).toBeVisible();
  await expect(page.getByRole('radio', { name: /Toyota Camry/ })).toBeChecked();
  await page.getByRole('radio', { name: /Kia Sorento/ }).check({ force: true });
  await page.getByRole('link', { name: /Choose the Kia Sorento for 350 AZN/ }).click();
  await page.getByRole('radio', { name: /Full cover/ }).check({ force: true });
  // 350 for five days, 60 for full cover, 25 for the child seat
  await expect(page.locator('#sideReview').getByText('435 AZN').first()).toBeVisible();
  await page.getByRole('link', { name: 'Continue' }).click();
  await page.getByLabel('Full name, as on the driving licence').fill('Max Weber');
  await page.getByLabel('Phone, with country code').fill('+49 151 2345678');
  await page.getByLabel('Email for the voucher').fill('max@example.com');
  await page.getByRole('button', { name: /Pay 435 AZN/ }).click();
  await expect(page.locator('#pay').getByText(SOON)).toBeVisible();
  await page.getByRole('link', { name: 'Payment went through' }).click();
  await expect(page.getByRole('heading', { name: /Booked/ })).toBeVisible();
  await page.getByRole('link', { name: 'See the pick-up check' }).click();
  for (const s of ['Front', 'Back', 'Left side', 'Right side', 'Front seats', 'Back seat', 'Boot', 'Fuel and kilometres'])
    await page.getByRole('button', { name: 'Take the photo: ' + s, exact: true }).click();
  await page.getByRole('button', { name: 'I agree, I have the keys' }).click();
  await expect(page.getByText('Return confirmed by both')).toBeVisible();
  w.check();
});

test('no page of the rental flow scrolls sideways', async ({ page }) => {
  for (const v of ['rent', 'request', 'offers', 'offer-khazar', 'offer-gobustan', 'offer-shirvan', 'compare', 'review', 'details', 'pay', 'booked', 'handover']) {
    await page.goto('/baku/rent#' + v);
    await expect(page.locator('section.v.on')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), v).toBeLessThanOrEqual(0);
  }
});
