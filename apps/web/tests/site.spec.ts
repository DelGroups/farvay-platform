import { expect, test } from '@playwright/test';
import { watch } from './helpers';

const PAGES = ['/', '/baku', '/baku/transfers', '/baku/hotels', '/baku/tickets', '/account'];

test.describe('every page', () => {
  for (const path of PAGES) {
    test(`${path} loads with no broken files or script errors`, async ({ page }) => {
      const w = watch(page);
      await page.goto(path, { waitUntil: 'networkidle' });
      await expect(page.locator('h1').first()).toBeAttached();
      w.check();
    });

    test(`${path} has its content in the server HTML, structured data and a plain-text twin`, async ({ request }) => {
      const res = await request.get(path);
      expect(res.status()).toBe(200);
      const html = await res.text();
      // Agent-friendly SOP §1: real content before any script runs
      expect(html).toMatch(/<h1[^>]*>/);
      expect(html).toMatch(/<link rel="canonical" href="https?:\/\/[^"]+">/);
      const lds = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map((m) => JSON.parse(m[1]!));
      expect(lds.length).toBeGreaterThan(0);
      // No leftover design-preview links
      expect(html).not.toContain('claude.ai/artifact');

      const md = await request.get(path, { headers: { Accept: 'text/markdown' } });
      expect(md.headers()['content-type']).toContain('text/markdown');
      expect(await md.text()).toMatch(/^# /);
    });
  }

  test('the transfer page and the API show the same prices', async ({ request }) => {
    const md = await (await request.get('/baku/transfers.md')).text();
    const api = await (await request.get('/api/v1/transfers/prices?from=gyd&to=city-centre')).json();
    expect(api.prices).toHaveLength(8);
    for (const p of api.prices) expect(md).toContain(`| ${p.name} | up to ${p.people} |`), expect(md).toContain(`${p.price} AZN |`);
    const missing = await request.get('/api/v1/transfers/prices?from=gyd&to=moon');
    expect(missing.status()).toBe(404);
    expect((await missing.json()).error.code).toBe('road_not_found');
  });

  test('agents can find the site guide, sitemap and API description', async ({ request }) => {
    expect(await (await request.get('/robots.txt')).text()).toMatch(/Content-Signal: search=yes, ai-input=yes|Disallow: \//);
    expect(await (await request.get('/llms.txt')).text()).toContain('/baku/transfers.md');
    expect(await (await request.get('/sitemap.xml')).text()).toContain('/baku/hotels');
    expect((await (await request.get('/openapi.json')).json()).openapi).toBe('3.1.0');
    expect((await (await request.get('/.well-known/api-catalog')).json()).linkset[0]['service-desc'][0].href).toContain('/openapi.json');
  });

  test('an unknown address shows a helpful page', async ({ page }) => {
    const res = await page.goto('/partners');
    expect(res?.status()).toBe(404);
    await expect(page.getByRole('heading', { name: 'This page is not here yet' })).toBeVisible();
    await page.getByRole('link', { name: 'Transfers in Baku' }).click();
    await expect(page).toHaveURL(/\/baku\/transfers$/);
  });
});

test.describe('Home leads to the next page', () => {
  test('one sentence to Chista opens the transfer page with the trip filled in', async ({ page }) => {
    const w = watch(page);
    await page.goto('/');
    const say = page.locator('#say');
    await say.fill('Airport to Fairmont Baku on 6 February at 9:30 for 2 people');
    await say.press('Enter');
    // Chista shows what it understood; the traveller confirms
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.waitForURL(/\/baku\/transfers#transfer--gyd--fairmont/);
    await expect(page.locator('#transfer').getByLabel('To', { exact: true })).toHaveValue(/Fairmont/);
    w.check();
  });

  test('a hotel sentence opens the hotel results', async ({ page }) => {
    await page.goto('/');
    await page.locator('#say').fill('hotel in Baku old city 14 to 17 March 2 guests');
    await page.locator('#say').press('Enter');
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.waitForURL(/\/baku\/hotels#results--old-city/);
  });
});

// farvay.com belongs to someone else: no page, plain-text twin or machine file may send people or mail there.
test('no address points to a domain Farvay does not own', async ({ request }) => {
  const paths = ['/', '/baku', '/baku/transfers', '/baku/hotels', '/baku/tickets', '/account', '/partner', '/admin'];
  const files = ['/llms.txt', '/sitemap.xml', '/robots.txt', '/openapi.json', '/.well-known/api-catalog', '/account.md', '/baku.md', '/index.md'];
  for (const p of [...paths, ...files]) {
    const body = await (await request.get(p)).text();
    expect(body, p).not.toMatch(/farvay\.com/i);
  }
  // Until Farvay has its own email domain, contact links lead to the help page.
  const account = await (await request.get('/account')).text();
  expect(account).toContain('/account#help');
});
