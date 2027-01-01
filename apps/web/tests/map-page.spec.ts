import { expect, test } from '@playwright/test';

// The Baku map (ADR 0029): a guide to places and the walk there, readable without scripts. The visitor's position is
// asked only when Directions is pressed, once (Del, 2027-01-01); refused or outside Baku, the way from Fountains Square.

test('the map page holds every place, its facts and its walk as text, with JSON-LD', async ({ request }) => {
  const res = await request.get('/baku/map');
  expect(res.status()).toBe(200);
  const html = await res.text();
  for (const id of ['maiden', 'shirvan', 'carpet', 'metro1', 'eat1', 'wc1']) expect(html).toContain(`id="place-${id}"`);
  expect(html).toContain('href="/baku/tickets/maiden-tower"');
  expect(html).toMatch(/href="\/baku\/transfers\?to=Little%20Venice"/);
  expect(html).toContain('Arrive at Maiden Tower');
  expect(html).toContain('Stand-in map © OpenStreetMap');
  expect(html).toContain('Diego Delso (<a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>)');
  expect(html).not.toContain('geolocation');
  const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1]!);
  const items = ld['@graph'][1].itemListElement.map((i: { item: { name: string } }) => i.item.name);
  expect(items).toContain("Shirvanshahs' Palace");
  const md = await (await request.get('/baku/map.md')).text();
  expect(md).toContain('### Maiden Tower');
  expect(md).toContain('On foot from Icherisheher metro');
  expect(await (await request.get('/llms.txt')).text()).toContain('/baku/map.md');
  expect(await (await request.get('/baku')).text()).toContain('<a href="/baku/map">Open the Baku map</a>');
});

test('a person or an agent picks a place and sees the way from where they are', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // Standing on Nizami Street, a short walk from the old city.
  await page.context().grantPermissions(['geolocation']);
  await page.context().setGeolocation({ latitude: 40.3722, longitude: 49.8405 });
  await page.goto('/baku/map');
  await expect(page.getByRole('heading', { name: 'Baku on one map' })).toBeVisible();
  // Layers: essentials are off at first, then on.
  const wc = page.getByRole('link', { name: /Public toilet|Toilet/ }).first();
  await expect(wc).toBeHidden();
  await page.getByRole('button', { name: 'Essentials' }).click();
  await expect(page.getByRole('button', { name: 'Essentials' })).toHaveAttribute('aria-pressed', 'true');
  await expect(wc).toBeVisible();

  await page.getByRole('link', { name: /Maiden Tower/ }).first().click();
  await expect(page).toHaveURL(/#place-maiden$/);
  const art = page.locator('#place-maiden');
  await expect(art.getByRole('heading', { name: 'Maiden Tower' })).toBeVisible();
  await expect(art.getByRole('link', { name: /Get tickets, from 19 AZN/ })).toHaveAttribute('href', '/baku/tickets/maiden-tower');
  // A place alone shows its pin and its short facts; the way appears only after pressing Directions (Del, 2027-01-01).
  await expect(art.getByText('from Fountains Square', { exact: true })).toBeHidden();
  await expect(page.locator('.line')).toHaveAttribute('d', '');
  await art.getByText('Directions', { exact: true }).click();
  // The way starts where the visitor stands, with no start to choose, and follows the streets (Del, 2027-01-01).
  await expect(art.locator('.here')).toContainText(/\d+ min walk · [\d.]+ k?m/);
  await expect(art.locator('.here .steps li').first()).toContainText(/^Start/);
  await expect(art.locator('.here .steps li').last()).toHaveText('You have arrived');
  await expect(art.locator('.here')).not.toContainText('straight line');
  await expect(art.locator('.here')).toContainText('from where you are');
  await expect(art.getByRole('radio')).toHaveCount(0);
  await expect(art.getByText('from Fountains Square', { exact: true })).toBeHidden();
  await expect(page.locator('.line')).toHaveAttribute('d', /^M[\d.-]+ [\d.-]+(L[\d.-]+ [\d.-]+){5,}$/);
  await expect(page.locator('.line')).not.toHaveAttribute('stroke-dasharray', /\d/);
  await expect(page.locator('.start')).toContainText('You');
  // Another start, searched like on a map: a place with its own walk, then any place, then back to where I am.
  const box = art.getByRole('combobox', { name: 'Start from' });
  await box.fill('metro');
  await expect(art.getByRole('option').first()).toHaveText(/^Icherisheher metro/); // names before descriptions
  await art.getByRole('option').first().click();
  await expect(art.getByText('from Icherisheher metro', { exact: true })).toBeVisible();
  await expect(page.locator('.start')).toContainText('Icherisheher metro');
  await expect(page.locator('.line')).toHaveAttribute('d', /^M[\d.]+ [\d.]+L[\d.]+ [\d.]+L/);
  await box.fill('shirv');
  await box.press('ArrowDown');
  await box.press('Enter');
  await expect(art.locator('.here')).toContainText("from Shirvanshahs' Palace");
  await expect(art.locator('.here .steps li').last()).toHaveText('You have arrived');
  await expect(art.getByText('from Icherisheher metro', { exact: true })).toBeHidden();
  await box.fill('nowhere at all');
  await expect(art.getByRole('option', { name: /No place by that name/ })).toBeVisible();
  await box.press('Escape');
  await art.getByRole('button', { name: 'Where I am' }).click();
  await expect(art.locator('.here')).toContainText('from where you are');
  await expect(page.locator('.start')).toContainText('You');
  // Closing Directions takes the way off the map again.
  await art.getByText('Directions', { exact: true }).click();
  await expect(page.locator('.line')).toHaveAttribute('d', '');

  // A pin on the map opens a place too, and the address alone opens it after a reload.
  await art.getByRole('link', { name: 'All places' }).click();
  await expect(page.getByRole('heading', { name: 'Baku on one map' })).toBeVisible();
  await page.goto('/baku/map#place-carpet');
  await expect(page.locator('#place-carpet').getByRole('heading', { name: 'Carpet Museum' })).toBeVisible();
  await expect(page.locator('.line')).toHaveAttribute('d', ''); // no way drawn until Directions is pressed
  await page.locator('#place-carpet').getByRole('link', { name: 'All places' }).click();
  await page.getByRole('button', { name: /^Maiden Tower,/ }).click();
  await expect(page).toHaveURL(/#place-maiden$/);
  await page.getByRole('button', { name: 'Zoom in' }).click();
  expect(errors).toEqual([]);
});

test('refused or outside Baku, Directions shows the way from Fountains Square and says why', async ({ browser }) => {
  const denied = await browser.newContext();
  const page = await denied.newPage();
  await page.goto('/baku/map#place-maiden');
  const art = page.locator('#place-maiden');
  await art.getByText('Directions', { exact: true }).click();
  await expect(art.locator('.here')).toHaveText(/could not see where you are/);
  await expect(art.getByText('from Fountains Square', { exact: true })).toBeVisible();
  await expect(page.locator('.line')).toHaveAttribute('d', /^M[\d.]+ [\d.]+L/);
  await expect(page.locator('.start')).toContainText('Fountains Square');
  await denied.close();

  const away = await browser.newContext({ permissions: ['geolocation'], geolocation: { latitude: 52.52, longitude: 13.405 } });
  const p2 = await away.newPage();
  await p2.goto('/baku/map#place-maiden');
  await p2.locator('#place-maiden').getByText('Directions', { exact: true }).click();
  await expect(p2.locator('#place-maiden .here')).toHaveText(/not in Baku right now/);
  await expect(p2.locator('#place-maiden').getByText('from Fountains Square', { exact: true })).toBeVisible();
  await away.close();

  // In Baku, but beyond the streets this map knows (by the airport road): the way from Fountains Square, and why.
  const edge = await browser.newContext({ permissions: ['geolocation'], geolocation: { latitude: 40.44, longitude: 49.99 } });
  const p3 = await edge.newPage();
  await p3.goto('/baku/map#place-maiden');
  await p3.locator('#place-maiden').getByText('Directions', { exact: true }).click();
  await expect(p3.locator('#place-maiden .here')).toHaveText(/outside the part of Baku this map shows/);
  await edge.close();
});
