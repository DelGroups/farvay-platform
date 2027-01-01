import { expect, type BrowserContext, type Page, type TestInfo } from '@playwright/test';

/** Collects script errors and failed requests (404, broken pictures) while a test runs. */
export function watch(page: Page) {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(`script error: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/WebGL|GPU|swiftshader/i.test(m.text())) problems.push(`console: ${m.text()}`);
  });
  page.on('response', (r) => {
    const u = new URL(r.url());
    if (r.status() >= 400 && u.origin === new URL(page.url() || r.url()).origin) problems.push(`${r.status()} ${u.pathname}`);
  });
  page.on('requestfailed', (r) => {
    if (!/ERR_ABORTED/.test(r.failure()?.errorText ?? '')) problems.push(`failed ${r.url()}`);
  });
  return {
    problems,
    check: () => expect(problems, problems.join('\n')).toEqual([]),
  };
}

/** Waits until the page shows a given step address (#request, #offers ...). */
export async function at(page: Page, hash: string) {
  await page.waitForFunction((x) => location.hash === x, hash);
  await page.waitForTimeout(80);
}

/**
 * Gives every test in a file its own sign-in address (per screen size and per retry), so the
 * sign-in limit is not shared with the other tests running beside it, and a retry does not
 * inherit the first try's codes. `slot` is the file's own number (1-40).
 */
export function ownAddress(test: { beforeEach: (fn: (args: { context: BrowserContext }, info: TestInfo) => Promise<void>) => void }, slot: number) {
  test.beforeEach(async ({ context }, info) => {
    const n = slot * 6 + info.retry * 2 + (info.project.name === 'phone' ? 1 : 0);
    await context.setExtraHTTPHeaders({ 'x-forwarded-for': `198.18.7.${n}` });
  });
}
