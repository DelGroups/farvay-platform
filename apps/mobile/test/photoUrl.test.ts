import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lobbyPicUrl, okPhotoUrl } from '../src/lib/photoUrl.ts';

test('the token goes only to offer-photo addresses on our own host', () => {
  assert.ok(okPhotoUrl('/api/v1/transfers/offers/ab-12/photos/c3'));
  for (const bad of ['@evil.example/x', '//evil.example/api/v1/transfers/offers/a/photos/b', 'https://evil.example/api/v1/transfers/offers/a/photos/b', '/api/v1/transfers/offers/a/photos/b/../../me', '/api/v1/me/export', '/api/v1/transfers/offers/a/photos/b?x=1'])
    assert.equal(okPhotoUrl(bad), false, bad);
});

test('Lobby pictures load only from the site itself', () => {
  assert.equal(lobbyPicUrl('/api/v1/community/photos/ab?size=small', 'https://ride2room.com', 'ride2room.com'), 'https://ride2room.com/api/v1/community/photos/ab?size=small');
  assert.equal(lobbyPicUrl('https://ride2room.com/assets/av/a.webp', '', 'ride2room.com'), 'https://ride2room.com/assets/av/a.webp');
  for (const bad of [null, '', '//evil.example/a.png', 'https://evil.example/a.png', 'http://ride2room.com/a.png', 'javascript:alert(1)', 'https://ride2room.com.evil.example/a.png'])
    assert.equal(lobbyPicUrl(bad, 'https://ride2room.com', 'ride2room.com'), null, String(bad));
});
