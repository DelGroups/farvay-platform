import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, cleanWants, nightsBetween, openAnswers, starsFrom, type PriceRequest } from '../src/lib/hotels.ts';

test('no wishes are sent as no wishes at all', () => {
  assert.equal(cleanWants({ stars: [], facilities: [], areas: [], breakfast: false }), undefined);
  assert.deepEqual(cleanWants({ stars: [4, 5], breakfast: true, facilities: ['pool'] }), { stars: [4, 5], breakfast: true, facilities: ['pool'] });
});

test('"4 stars or more" is 4 and 5', () => {
  assert.deepEqual(starsFrom(4), [4, 5]);
  assert.deepEqual(starsFrom(5), [5]);
  assert.equal(starsFrom(null), undefined);
});

test('days and nights count whole days, across months', () => {
  assert.equal(addDays('2027-01-30', 3), '2027-02-02');
  assert.equal(nightsBetween('2027-01-15', '2027-01-18'), 3);
});

test('only open prices are offered, lowest first', () => {
  const r = { answers: [
    { id: 'a', status: 'open', total: 300 },
    { id: 'b', status: 'waiting', total: null },
    { id: 'c', status: 'open', total: 250 },
    { id: 'd', status: 'expired', total: 100 },
  ] } as unknown as PriceRequest;
  assert.deepEqual(openAnswers(r).map((x) => x.id), ['c', 'a']);
});
