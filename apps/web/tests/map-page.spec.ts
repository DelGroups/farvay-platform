import { expect, test } from '@playwright/test';

// The Baku map (ADR 0029): a guide to places and the walk there, readable without scripts, never asking for location.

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

test('a person or an agent picks a place, sees its walk, and switches the start', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.context().grantPermissions([]);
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
  await expect(art.getByText('from Fountains Square')).toBeHidden();
  await expect(page.locator('.line')).toHaveAttribute('d', '');
  await art.getByText('Directions', { exact: true }).click();
  await expect(art.getByText('from Fountains Square')).toBeVisible();
  await expect(page.locator('.line')).toHaveAttribute('d', /^M[\d.]+ [\d.]+L/);
  await art.getByRole('radio', { name: 'Icherisheher metro' }).click();
  await expect(art.getByRole('radio', { name: 'Icherisheher metro' })).toHaveAttribute('aria-checked', 'true');
  await expect(art.getByText('from Icherisheher metro')).toBeVisible();
  await expect(art.getByText('from Fountains Square')).toBeHidden();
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
