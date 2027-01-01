import { test } from 'node:test';
import assert from 'node:assert/strict';
import { azn, bakuIso, bakuTime, bakuWhen, dayLabel, inMinutes, luggagePointsOf, nextPickup, peopleBags } from '../src/lib/format.ts';

test('prices always carry AZN', () => {
  assert.equal(azn(26), '26 AZN');
  assert.equal(azn(1140), '1,140 AZN');
  assert.equal(azn(12.5), '12.50 AZN');
});

test('times are Baku time (UTC+4) whatever the phone zone', () => {
  assert.equal(bakuTime('2027-01-02T10:30:00Z'), '14:30');
  assert.equal(bakuWhen('2027-01-02T10:30:00Z'), 'Sat 2 Jan, 14:30');
  assert.equal(dayLabel('2027-01-02'), 'Sat 2 Jan');
  // late evening UTC is already the next day in Baku
  assert.equal(bakuWhen('2027-01-01T21:15:00Z'), 'Sat 2 Jan, 01:15');
});

test('pickup times go to the API with the Baku offset', () => {
  assert.equal(bakuIso(new Date('2027-02-06T05:30:00Z')), '2027-02-06T09:30:00+04:00');
});

test('next pickup is at least an hour away, on a quarter hour', () => {
  const now = new Date('2027-01-01T10:07:00Z');
  const p = nextPickup(now);
  assert.equal(p.toISOString(), '2027-01-01T11:15:00.000Z');
  assert.ok(p.getTime() - now.getTime() >= 60 * 60_000);
});

test('minutes until', () => {
  const now = Date.parse('2027-01-01T10:00:00Z');
  assert.equal(inMinutes('2027-01-01T10:04:00Z', now), 'in 4 min');
  assert.equal(inMinutes('2027-01-01T11:20:00Z', now), 'in 1 h 20 min');
  assert.equal(inMinutes('2027-01-01T09:00:00Z', now), 'now');
});

test('luggage points follow the points the API publishes', () => {
  const pts = { cabin: 1, medium: 2, large: 3, xl: 4 };
  assert.equal(luggagePointsOf({ cabin: 1, medium: 0, large: 2, xl: 1 }, pts), 11);
  assert.equal(luggagePointsOf({ cabin: 2, medium: 0, large: 0, xl: 0 }, {}), 0);
});

test('people and bags words', () => {
  assert.equal(peopleBags(1, 1), '1 person · 1 bag');
  assert.equal(peopleBags(2, 3), '2 people · 3 bags');
});
