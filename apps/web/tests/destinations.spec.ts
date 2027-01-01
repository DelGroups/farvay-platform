import { expect, test } from '@playwright/test';
import { CITIES, COUNTRIES, cityDay, cityIso, cityMoment, cityOf, currencyOf, findCity, offsetAt } from '../lib/destinations';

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
