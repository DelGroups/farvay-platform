import { expect, test } from '@playwright/test';
import { code, person } from './admin-person';

// These tests shorten the server's shared admin session limits for a few seconds. Any other admin test running
// at the same time would see its panel close, so the 'timing' project runs this file only after all others.
// The last test removes every other owner, so it must stay last (tests in one file run in order).

test('the server closes the panel when unused or too long, and asks the device again for sensitive steps', async ({ browser }) => {
  const ctx = await browser.newContext();
  const p = await person(ctx, 'clock@demo-admin.example');
  await p.signIn();
  expect(await p.run('addDevice')).toBe('ok');
  const set = (values: Record<string, number>) => p.page.request.put('/api/v1/admin/rules', { data: { values } });
  const wait = (ms: number) => new Promise((d) => setTimeout(d, ms));
  try {
    // A device check counts for freshMinutes (here about one second) for sensitive steps.
    expect((await set({ 'session.freshMinutes': 0.02 })).status()).toBe(200);
    await wait(1800);
    const stale = await p.api.post('/api/v1/admin/backup-codes');
    expect(stale.status()).toBe(403);
    expect(await code(stale)).toBe('fresh_check_needed');
    expect((await p.api.get('/api/v1/admin/me')).status()).toBe(200); // reading still works
    expect(await p.run('confirmDevice')).toBe('ok');
    expect((await p.api.post('/api/v1/admin/backup-codes')).status()).toBe(201);
    expect((await set({ 'session.freshMinutes': 5, 'session.idleMinutes': 0.03 })).status()).toBe(200);

    // Away for longer than idleMinutes: the server ends the session itself.
    await wait(2500);
    const away = await p.api.get('/api/v1/admin/me');
    expect(away.status()).toBe(401);
    expect(await away.json()).toMatchObject({ error: { code: 'session_ended', details: { reason: 'away' } } });
    expect((await p.api.get('/api/auth/get-session')).status()).toBe(200);
    expect(await (await p.api.get('/api/auth/get-session')).json()).toBeNull();
  } finally {
    // Put the usual values back with a fresh sign-in.
    await p.signIn();
    expect(await p.run('confirmDevice')).toBe('ok');
    expect((await set({ 'session.freshMinutes': 5, 'session.idleMinutes': 30, 'session.maxHours': 12 })).status()).toBe(200);
  }
  // Rules are only for the team.
  expect(await code(await p.page.request.put('/api/v1/admin/rules', { headers: { cookie: '' }, data: { values: { x: 1 } } }))).toBe('sign_in_required');
  await ctx.close();
});

test('the background check does not keep an unused panel open', async ({ browser }) => {
  test.setTimeout(90000);
  const ctx = await browser.newContext();
  const p = await person(ctx, 'quiet@demo-admin.example');
  await p.signIn();
  expect(await p.run('addDevice')).toBe('ok');
  const set = (values: Record<string, number>) => p.page.request.put('/api/v1/admin/rules', { data: { values } });
  const wait = (ms: number) => new Promise((d) => setTimeout(d, ms));
  try {
    expect((await set({ 'session.idleMinutes': 0.6 })).status()).toBe(200); // 36 seconds
    // The rules call above was the last use. The page's minute check only asks; it never counts as use.
    await wait(25000);
    expect((await p.api.get('/api/v1/admin/session')).status()).toBe(200);
    await wait(14000);
    const gone = await p.api.get('/api/v1/admin/session');
    expect(gone.status()).toBe(401);
    expect(await gone.json()).toMatchObject({ error: { code: 'session_ended', details: { reason: 'away' } } });
  } finally {
    await p.signIn();
    expect(await p.run('confirmDevice')).toBe('ok');
    expect((await set({ 'session.idleMinutes': 30 })).status()).toBe(200);
  }
  await ctx.close();
});

test('the last owner can never be lowered or removed', async ({ browser }) => {
  const ctx = await browser.newContext();
  const owner = await person(ctx, 'limits@demo-admin.example');
  await owner.signIn();
  expect(await owner.run('addDevice')).toBe('ok');
  const staff = (await (await owner.api.get('/api/v1/admin/staff')).json()).staff as { id: string; email: string; role: string }[];
  const self = staff.find((s) => s.email === 'limits@demo-admin.example');
  for (const s of staff.filter((x) => x.role === 'owner' && x.id !== self!.id))
    expect((await owner.page.request.delete(`/api/v1/admin/staff/${s.id}`)).status()).toBe(200);
  const lower = await owner.api.patch(`/api/v1/admin/staff/${self!.id}`, { role: 'support' });
  expect(lower.status()).toBe(409);
  expect(await code(lower)).toBe('last_owner');
  expect(await code(await owner.page.request.delete(`/api/v1/admin/staff/${self!.id}`))).toBe('last_owner');
  await ctx.close();
});
