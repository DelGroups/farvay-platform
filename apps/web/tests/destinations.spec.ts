import { expect, test } from '@playwright/test';
import { CITIES, COUNTRIES, cityDay, cityIso, cityMoment, cityOf, currencyOf, findCity, offsetAt, servedCity, servesCity } from '../lib/destinations';

// ADR 0053: one list of countries and cities; time and money come from the city, never from a literal.
test('every city is complete and points at a known country', () => {
  const ids = new Set<string>();
  for (const c of CITIES) {
    expect(c.id).toMatch(/^[a-z][a-z-]*$/);
    expect(ids.has(c.id)).toBe(false);
    ids.add(c.id);
    expect(COUNTRIES.some((k) => k.id === c.country)).toBe(true);
    expect(() => new Intl.DateTimeFormat('en', { timeZone: c.zone })).not.toThrow();
    expect(c.services.length).toBeGreaterThan(0);
    for (const a of c.airports) expect(a.code).toMatch(/^[A-Z]{3}$/);
  }
  for (const k of COUNTRIES) expect(k.currency).toMatch(/^[A-Z]{3}$/);
});

test('city time: Baku is UTC+4 all year, and the launch city fills in for old records', () => {
  expect(offsetAt('baku', new Date('2027-07-01T00:00:00Z'))).toBe('+04:00');
  expect(cityIso('baku', '2027-02-06', '09:30')).toBe('2027-02-06T09:30:00+04:00');
  expect(cityMoment(null, '2027-02-06', '09:30').toISOString()).toBe('2027-02-06T05:30:00.000Z');
  expect(cityDay('baku', new Date('2027-02-06T21:00:00Z'))).toBe('2027-02-07');
  expect(cityOf().id).toBe('baku');
  expect(currencyOf('baku')).toBe('AZN');
  expect(findCity('nowhere')).toBeUndefined();
  expect(() => cityOf('nowhere')).toThrow();
});

test('public list of destinations', async ({ request }) => {
  const res = await request.get('/api/v1/destinations');
  expect(res.ok()).toBe(true);
  const body = await res.json();
  const baku = body.cities.find((c: { id: string }) => c.id === 'baku');
  expect(baku).toMatchObject({ country: 'az', currency: 'AZN', zone: 'Asia/Baku' });
  expect(baku.airports[0].code).toBe('GYD');
  expect(baku.services.map((s: { id: string }) => s.id)).toContain('transfers');
});

test('no hard-coded Baku clock outside the destinations list', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const bad: string[] = [];
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.tsx?$/.test(e.name) && !p.endsWith(path.join('lib', 'destinations.ts'))) {
        fs.readFileSync(p, 'utf8')
          .split('\n')
          .forEach((line, i) => {
            if (/Asia\/Baku|T[^`'"]*\+04:00|\+ 4 \* 36/.test(line) && !/example/.test(line)) bad.push(`${p}:${i + 1}`);
          });
      }
    }
  };
  for (const d of ['lib', 'server', 'app']) walk(path.join(process.cwd(), d));
  expect(bad).toEqual([]);
});

test('a company sees and answers only requests of its own cities', () => {
  expect(servesCity(['baku'], 'baku')).toBe(true);
  expect(servesCity(['tbilisi'], 'baku')).toBe(false);
  // Companies from before ADR 0053 carry no list: they work in the launch city only.
  expect(servesCity([], 'baku')).toBe(true);
  expect(servesCity(null, 'tbilisi')).toBe(false);
  expect(servedCity(undefined, 'transfers')?.id).toBe('baku');
  expect(servedCity('nowhere', 'transfers')).toBeNull();
  expect(servedCity('baku', 'rent')).toBeNull();
});

test('a ride names its city; a city not served is refused', async ({ playwright, baseURL, isMobile }) => {
  test.skip(isMobile, 'API tests run once');
  const t = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { 'x-forwarded-for': '198.18.9.1', origin: baseURL! } });
  const email = `city-${Date.now()}@example.com`;
  expect((await t.post('/api/auth/email-otp/send-verification-otp', { data: { email, type: 'sign-in' } })).status()).toBe(200);
  expect((await t.post('/api/auth/sign-in/email-otp', { data: { email, otp: '123456' } })).status()).toBe(200);
  const base = { from: 'Baku airport', to: 'City centre', pickupAt: new Date(Date.now() + 4 * 864e5).toISOString(), car: 'sedan', level: 'comfort', people: 2 };
  const key = () => `city-${Math.random().toString(36).slice(2)}`;
  const no = await t.post('/api/v1/transfers/requests', { headers: { 'Idempotency-Key': key() }, data: { ...base, city: 'nowhere' } });
  expect(no.status()).toBe(422);
  expect((await no.json()).error.code).toBe('city_not_served');
  const ok = await t.post('/api/v1/transfers/requests', { headers: { 'Idempotency-Key': key() }, data: base });
  expect(ok.status(), await ok.text()).toBe(201);
  expect((await ok.json()).request.city).toBe('baku');
});

// ADR 0053: prices use the city's currency. This list of files still writing AZN may only shrink.
test('no new literal AZN in server code', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const still = new Set([
    'server/way.ts', 'server/transfers/hotel-ride.ts', 'server/partner/money.ts', 'server/demo.ts', 'server/community/chista.ts',
    'server/community/sharing-api.ts', 'server/db/schema.ts',
  ]);
  const bad: string[] = [];
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.tsx?$/.test(e.name)) {
        const rel = path.relative(process.cwd(), p).split(path.sep).join('/');
        if (!still.has(rel) && /'AZN'/.test(fs.readFileSync(p, 'utf8'))) bad.push(rel);
      }
    }
  };
  walk(path.join(process.cwd(), 'server'));
  expect(bad).toEqual([]);
});
