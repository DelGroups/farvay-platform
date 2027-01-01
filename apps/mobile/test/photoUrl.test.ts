import assert from 'node:assert/strict';
import { test } from 'node:test';
import { okPhotoUrl } from '../src/lib/photoUrl.ts';

test('the token goes only to offer-photo addresses on our own host', () => {
  assert.ok(okPhotoUrl('/api/v1/transfers/offers/ab-12/photos/c3'));
  for (const bad of ['@evil.example/x', '//evil.example/api/v1/transfers/offers/a/photos/b', 'https://evil.example/api/v1/transfers/offers/a/photos/b', '/api/v1/transfers/offers/a/photos/b/../../me', '/api/v1/me/export', '/api/v1/transfers/offers/a/photos/b?x=1'])
    assert.equal(okPhotoUrl(bad), false, bad);
});
