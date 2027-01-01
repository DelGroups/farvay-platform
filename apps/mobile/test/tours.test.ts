import { test } from 'node:test';
import assert from 'node:assert/strict';
import { includedWords, openTourOffers, type TourBooking, type TourOffer } from '../src/lib/tours.ts';

const offer = (id: string, price: number, status = 'open', includes: TourOffer['includes'] = null) => ({ id, price, status, includes, company: { id: 'c', name: 'C', rating: null, tours: 0, sample: true }, validUntil: '' }) as TourOffer;

test('only open offers of a request still asking, lowest first', () => {
  const b = { status: 'asking', offers: [offer('a', 300), offer('b', 200), offer('c', 100, 'ended')] } as unknown as TourBooking;
  assert.deepEqual(openTourOffers(b).map((o) => o.id), ['b', 'a']);
  assert.deepEqual(openTourOffers({ ...b, status: 'awaiting_payment' }), []);
});

test('what an offer includes, in words', () => {
  assert.equal(includedWords(offer('a', 1, 'open', { tickets: true, lunch: true })), 'Car, guide, entry tickets, lunch');
  assert.equal(includedWords(offer('a', 1)), 'Car and guide only');
});
