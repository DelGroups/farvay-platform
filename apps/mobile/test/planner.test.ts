import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planEnd, tripBody, type PlanForm } from '../src/lib/planner.ts';

const base: PlanForm = {
  start: '2027-02-01', adults: 2, children: 0, arrive: true, arriveAt: '13:00', leave: true, car: 'sedan', level: 'comfort',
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
