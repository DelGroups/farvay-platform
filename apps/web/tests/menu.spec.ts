import { expect, test } from '@playwright/test';

// The trip planner is live: every page's menu links to it and none says "Soon" (served over the designs).
for (const path of ['/', '/baku', '/baku/transfers', '/baku/hotels', '/baku/tickets', '/account', '/plan', '/baku/tours']) {
  test(`the menu on ${path} links to the trip planner`, async ({ request }) => {
    const html = await (await request.get(path)).text();
    expect(html).not.toContain('Trip planner <span class="soon">Soon</span>');
    expect(html).not.toContain('data-later="Trip planner"');
    // Tours are among the services beside the search, not in the menu (Del, 2026-12-31).
    const nav = html.match(/<nav aria-label="Main">[\s\S]*?<\/nav>/)![0];
    expect(nav).not.toMatch(/\/baku\/tours|>Tours</);
    expect(html).toMatch(/<nav aria-label="Main">[\s\S]*?(href="\/plan"|aria-current="page">Trip planner)[\s\S]*?<\/nav>/);
  });
}

test('Home and Baku list tours beside the other services', async ({ request }) => {
  expect(await (await request.get('/')).text()).toContain('<a class="lnk" href="/baku/tours"');
  expect(await (await request.get('/baku')).text()).toMatch(/<li><a href="\/baku\/tours"><span>Tours<\/span><b>from <span class="az" data-azn="\d+">/);
});
