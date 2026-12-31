import { expect, test } from '@playwright/test';

// Tours and the trip planner are live: every page's menu links to them, none says "Soon" (served over the designs).
for (const path of ['/', '/baku', '/baku/transfers', '/baku/hotels', '/baku/tickets', '/account', '/plan', '/baku/tours']) {
  test(`the menu on ${path} links to tours and the trip planner`, async ({ request }) => {
    const html = await (await request.get(path)).text();
    expect(html).not.toContain('Trip planner <span class="soon">Soon</span>');
    expect(html).not.toContain('data-later="Trip planner"');
    expect(html).toMatch(/<nav aria-label="Main">[\s\S]*?(href="\/baku\/tours"|aria-current="page">Tours)[\s\S]*?<\/nav>/);
    expect(html).toMatch(/<nav aria-label="Main">[\s\S]*?(href="\/plan"|aria-current="page">Trip planner)[\s\S]*?<\/nav>/);
  });
}

test('Home and Baku list tours beside the other services', async ({ request }) => {
  expect(await (await request.get('/')).text()).toContain('<a class="lnk" href="/baku/tours"');
  expect(await (await request.get('/baku')).text()).toMatch(/<li><a href="\/baku\/tours"><span>Tours<\/span><b>from <span class="az" data-azn="\d+">/);
});
