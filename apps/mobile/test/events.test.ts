import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bestSeats, hallParts, orderTotal, ticketCount, type EventSession, type Seat } from '../src/lib/events.ts';

const seat = (part: string, row: number, n: number, band: string, free = true): Seat => ({ id: `${part[0]}${row}-${n}`, label: '', part, row, seat: n, band, price: band === 'A' ? 50 : 30, free });
const hall: Seat[] = [];
for (let r = 1; r <= 3; r++) for (let n = 1; n <= 10; n++) hall.push(seat('Stalls', r, n, r === 1 ? 'A' : 'B', !(r === 2 && n >= 4 && n <= 7)));
for (let n = 1; n <= 10; n++) hall.push(seat('Balcony', 1, n, 'B'));

test('hall parts keep plan order with rows sorted', () => {
  const p = hallParts(hall);
  assert.deepEqual(p.map((x) => x.part), ['Stalls', 'Balcony']);
  assert.equal(p[0]!.rows.length, 3);
  assert.equal(p[0]!.free, 26);
});

test('let us choose: nearest the stage and the middle, side by side, one band', () => {
  assert.deepEqual(bestSeats(hall, 'A', 2)!.map((s) => s.id), ['S1-5', 'S1-6']);
  // Row 2 middle is taken: 4 seats in band B go to row 3's middle, not the balcony.
  assert.deepEqual(bestSeats(hall, 'B', 4)!.map((s) => s.id), ['S3-4', 'S3-5', 'S3-6', 'S3-7']);
  assert.equal(bestSeats(hall, 'A', 11), null);
});

test('totals for seats and for areas', () => {
  const s = { seats: hall, areas: null } as unknown as EventSession;
  assert.equal(orderTotal(s, ['S1-1', 'S2-1'], {}), 80);
  const a = { seats: null, areas: [{ id: 'stand', name: '', what: '', price: 30, left: 9 }] } as unknown as EventSession;
  assert.equal(orderTotal(a, [], { stand: 3 }), 90);
  assert.equal(ticketCount(['x'], { stand: 2 }), 3);
});
