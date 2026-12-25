import { expect, type Page } from '@playwright/test';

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
