import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FALLBACK, offers, pickCity, type City } from '../src/lib/destinations.ts';

const tbilisi = { ...FALLBACK, id: 'tbilisi', name: 'Tbilisi', services: [{ id: 'transfers', url: '' }] } as City;

test('the chosen city if still listed, else the first listed, else the launch city before the first read', () => {
  assert.equal(pickCity([FALLBACK, tbilisi], 'tbilisi').id, 'tbilisi');
  assert.equal(pickCity([tbilisi], 'gone').id, 'tbilisi');
  assert.equal(pickCity(null, 'tbilisi').id, FALLBACK.id);
});

test('services come from the city', () => {
  assert.equal(offers(tbilisi, 'transfers'), true);
  assert.equal(offers(tbilisi, 'hotels'), false);
});

test('a listed city with no services shows none; only the fallback shows all', () => {
  assert.equal(offers({ ...tbilisi, services: [] }, 'transfers'), false);
  assert.equal(offers(FALLBACK, 'hotels'), true);
});
