import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PLANNER_PLACES, planEnd, suggestRooms, tripBody, type PlanForm } from '../src/lib/planner.ts';

const base: PlanForm = {
  start: '2027-02-01', adults: 2, children: 0, childAges: [], rooms: 1, arrive: true, arriveAt: '13:00', leave: true, leaveAt: '10:00', car: 'sedan', level: 'comfort',
  luggage: { cabin: 1, medium: 0, large: 2, xl: 0 },
  stops: [{ town: 'baku', nights: 2, hotel: true, level: 'mid' }, { town: 'sheki', nights: 1, hotel: false, level: 'mid' }],
};

test('stops become rides in and out and a stay per stop that wants a hotel', () => {
  const b = tripBody(base);
  assert.deepEqual(b.rides, [
    { from: 'gyd', to: 'baku', day: '2027-02-01', at: '13:00' },
    { from: 'baku', to: 'sheki', day: '2027-02-03', at: '10:00' },
    { from: 'sheki', to: 'gyd', day: '2027-02-04', at: '10:00' },
  ]);
  assert.deepEqual(b.stays, [{ town: 'baku', checkIn: '2027-02-01', checkOut: '2027-02-03', level: 'mid', rooms: 1 }]);
  assert.equal(planEnd(base), '2027-02-04');
});

test('no rides means no bags are sent', () => {
  const b = tripBody({ ...base, arrive: false, leave: false, stops: [base.stops[0]!] });
  assert.equal(b.rides.length, 0);
  assert.equal('luggage' in b, false);
});

test('rooms, children ages and ride times go into the request', () => {
  const b = tripBody({ ...base, adults: 3, children: 2, childAges: [5, 9], rooms: 2, leaveAt: '16:00', stops: [base.stops[0]!, { ...base.stops[1]!, rideAt: '07:00' }] });
  assert.deepEqual(b.childAges, [5, 9]);
  assert.equal(b.stays[0]!.rooms, 2);
  assert.equal(b.rides[1]!.at, '07:00');
  assert.equal(b.rides[2]!.at, '16:00');
  assert.equal(suggestRooms(5), 3);
});

test('the fallback towns match the site planner towns', () => {
  const src = readFileSync(new URL('../../web/lib/towns.ts', import.meta.url), 'utf8');
  const block = src.slice(src.indexOf('export const TOWNS'), src.indexOf('} as const'));
  const ids = [...block.matchAll(/^  ([a-z]+): \{/gm)].map((m) => m[1]);
  assert.deepEqual(PLANNER_PLACES.map((p) => p.id), ids);
});

test('a Lobby route becomes planner stops', async () => {
  const { stopsFromRoute } = await import('../src/lib/planner.ts');
  assert.deepEqual(stopsFromRoute('baku2-sheki1-mars3-gabala0').map((s) => [s.town, s.nights]), [['baku', 2], ['sheki', 1], ['gabala', 1]]);
  assert.deepEqual(stopsFromRoute('Sheki').map((s) => s.town), ['sheki']);
});
