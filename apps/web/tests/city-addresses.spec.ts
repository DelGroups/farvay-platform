import { expect, test } from '@playwright/test';
import { liveCities, pagesOf } from '../lib/destinations';
import { PAGES } from '../lib/site';

// ADR 0053: every city's pages follow /{city} and /{city}/{service}, built from the destinations registry.

test('every live city and each of its services has its page and text twin', async ({ request }) => {
  for (const c of liveCities()) {
    for (const path of [`/${c.id}`, ...pagesOf(c).map((s) => `/${c.id}/${s}`)]) {
      const page = await request.get(path);
      expect(page.status(), path).toBe(200);
      expect(await page.text(), path).toContain(`rel="canonical" href="`);
      const md = await request.get(`${path}.md`);
      expect(md.status(), `${path}.md`).toBe(200);
      expect(md.headers()['content-type'], `${path}.md`).toContain('text/markdown');
    }
  }
});

test('every page in the sitemap list answers, and the markdown switch follows it', async ({ request }) => {
  for (const p of PAGES) {
    expect((await request.get(p.path)).status(), p.path).toBe(200);
    const md = await request.get(p.path, { headers: { Accept: 'text/markdown' } });
    expect(md.headers()['content-type'], p.path).toContain('text/markdown');
  }
});

test('an unknown city, a service the city does not have, or a wrong item is a 404', async ({ request }) => {
  const c = liveCities()[0]!;
  for (const path of ['/atlantis', '/atlantis.md', '/atlantis/transfers', '/atlantis/transfers.md', `/${c.id}/ferries`, `/${c.id}/ferries.md`, `/${c.id}.md/transfers`, `/${c.id}/tickets/no-such-place`, `/${c.id}/events/no-such-event`, `/${c.id}/hotels/anything`, '/atlantis/tickets/maiden-tower'])
    expect((await request.get(path, { maxRedirects: 0 })).status(), path).toBe(404);
});

test('fixed pages keep their own addresses beside the city pattern', async ({ request }) => {
  for (const path of ['/account', '/plan', '/community', '/llms.txt', '/robots.txt', '/live/me.js']) expect((await request.get(path)).status(), path).toBe(200);
  const c = liveCities()[0]!;
  const to = await request.get(`/${c.id}/tickets/maiden-tower`, { maxRedirects: 0 });
  expect(to.status()).toBe(308);
  expect(to.headers()['cache-control']).toContain('max-age=3600');
});

test('a service marked soon has a page that stays out of search, the sitemap and llms.txt', async ({ request }) => {
  for (const c of liveCities())
    for (const s of c.soon ?? []) {
      const page = await request.get(`/${c.id}/${s}`);
      expect(page.status()).toBe(200);
      expect(await page.text()).toContain('<meta name="robots" content="noindex">');
      expect(PAGES.some((p) => p.path === `/${c.id}/${s}`)).toBe(false);
      expect(await (await request.get('/llms.txt')).text()).not.toContain(`/${c.id}/${s}.md`);
    }
});
