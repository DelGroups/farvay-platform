import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bagLine, carFor, groupStep, timeLeft } from '../src/lib/sharing.ts';

test('the car that fits follows the site rule', () => {
  assert.equal(carFor(4, { small: 0, medium: 4, large: 0 }), 'sedan');
  assert.equal(carFor(4, { small: 0, medium: 0, large: 3 }), 'van');
  assert.equal(carFor(8, { small: 0, medium: 0, large: 0 }), null);
});

test('words', () => {
  assert.equal(bagLine({ small: 0, medium: 1, large: 0 }), '1 medium bag');
  assert.equal(bagLine({ small: 1, medium: 0, large: 2 }), '1 small, 2 large bags');
  assert.equal(bagLine({ small: 0, medium: 0, large: 0 }), 'no bags');
  assert.equal(timeLeft(new Date(Date.now() + 5 * 3600e3 + 20 * 60e3 + 5e3).toISOString()), '5 h 20 min left');
  assert.equal(timeLeft(new Date(Date.now() - 1000).toISOString()), 'time is up');
});

test('the next step of a group', () => {
  const g = (status: 'open' | 'asking' | 'picked', opener: boolean, offers = 0, mineDue = true) => ({ status, opener, offers: Array(offers).fill({}), parts: [{ mine: true, seats: 1, amountMinor: 100, status: mineDue ? 'due' : 'held' }] }) as never;
  assert.equal(groupStep(g('open', true)), 'ask_drivers');
  assert.equal(groupStep(g('open', false)), 'wait_drivers');
  assert.equal(groupStep(g('asking', false)), 'wait_offers');
  assert.equal(groupStep(g('asking', false, 2)), 'pick');
  assert.equal(groupStep(g('picked', false, 0, true)), 'pay');
  assert.equal(groupStep(g('picked', false, 0, false)), 'wait_others');
});
