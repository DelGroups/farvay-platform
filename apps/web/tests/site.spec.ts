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
test('no address points to a domain Ride2Room does not own', async ({ request }) => {
  const paths = ['/', '/baku', '/baku/transfers', '/baku/hotels', '/baku/tickets', '/account', '/partner', '/admin'];
  const files = ['/llms.txt', '/sitemap.xml', '/robots.txt', '/openapi.json', '/.well-known/api-catalog', '/account.md', '/baku.md', '/index.md'];
  for (const p of [...paths, ...files]) {
    const body = await (await request.get(p)).text();
    expect(body, p).not.toMatch(/farvay\.com/i);
  }
  // Until Ride2Room has its own email domain, contact links lead to the help page.
  const account = await (await request.get('/account')).text();
  expect(account).toContain('/account#help');
});

// The brand is Ride2Room (ADR 0013): no page, plain-text twin or machine file shows the old name, and every logo is the
// brand's logo with its name as the label.
test('every page shows the Ride2Room name and logo, never the old name', async ({ request }) => {
  const paths = ['/', '/baku', '/baku/transfers', '/baku/hotels', '/baku/tickets', '/account', '/partner', '/admin'];
  const files = ['/llms.txt', '/openapi.json', '/account.md', '/baku.md', '/index.md', '/baku/transfers.md', '/baku/hotels.md', '/baku/tickets.md'];
  for (const p of [...paths, ...files]) {
    const body = await (await request.get(p)).text();
    expect(body, p).not.toMatch(/\bFarvay\b|\bFARVAY\b/);
    if (paths.includes(p) || p === '/llms.txt') expect(body, p).toContain('Ride2Room');
  }
  for (const p of paths) {
    const body = await (await request.get(p)).text();
    const logos = body.match(/<svg class="logo"[^>]*>/g) ?? [];
    expect(logos.length, p).toBeGreaterThan(0);
    for (const l of logos) expect(l, p).toContain('aria-label="Ride2Room"');
  }
});

test('on a phone the Baku scene layers stay flat, so Safari does not run out of memory while scrolling', async ({ page }) => {
  await page.goto('/baku');
  await page.mouse.wheel(0, 600);
  const layers = await page.locator('#scene > .pl').evaluateAll((els) =>
    els.map((e) => { const s = getComputedStyle(e); return [s.animationName, s.transform, s.willChange].join(' '); }));
  expect(layers.length).toBeGreaterThan(3);
  const phone = (page.viewportSize()?.width ?? 1000) < 760;
  for (const l of layers) {
    if (phone) expect(l).toBe('none none auto');
    else expect(l).not.toBe('none none auto');
  }
  const lamps = await page.locator('#scene .lamp.show').evaluateAll((els) => els.map((e) => getComputedStyle(e).opacity));
  if (phone) for (const o of lamps) expect(o).toBe('0');
});

test('the privacy page tells drivers that their company sees them only while at work', async ({ request }) => {
  const html = await (await request.get('/account')).text();
  expect(html).toContain('If you drive for a company');
  expect(html).toContain('we delete the place within an hour');
});

test('the partner panel drops the sample week sum once real data is there', async ({ request }) => {
  // The route changes the design's exact text; if a new design import changes it, this fails instead of the sample staying.
  expect(await (await request.get('/partner')).text()).toContain("${window.PANEL_LIVE?0:S.kind==='room'");
});
