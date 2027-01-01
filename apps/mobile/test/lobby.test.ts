import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ago, count, mergePage } from '../src/lib/lobby.ts';

test('ago words', () => {
  const now = Date.parse('2027-01-10T12:00:00Z');
  assert.equal(ago('2027-01-10T11:59:40Z', now), 'just now');
  assert.equal(ago('2027-01-10T11:15:00Z', now), '45 min ago');
  assert.equal(ago('2027-01-10T10:00:00Z', now), '2 hours ago');
  assert.equal(ago('2027-01-09T12:00:00Z', now), '1 day ago');
  assert.equal(ago('2026-12-20T12:00:00Z', now), '20 Dec');
});

test('pages merge without doubles', () => {
  assert.deepEqual(mergePage([{ id: 'a' }, { id: 'b' }], [{ id: 'b' }, { id: 'c' }]).map((x) => x.id), ['a', 'b', 'c']);
  assert.equal(count(1, 'like'), '1 like');
  assert.equal(count(3, 'reply', 'replies'), '3 replies');
});

test('the messages count shows unread conversations and waiting requests', async () => {
  const { unreadThreads, addMessages } = await import('../src/lib/lobby.ts');
  const a = { handle: 'a', name: 'A', initials: 'A', colour: '1', idChecked: false, sample: false, avatarUrl: null };
  const t = (state: 'open' | 'request' | 'sent', unread: number) => ({ id: state + unread, state, with: a, last: null, unread, lastAt: '' });
  assert.equal(unreadThreads([t('open', 0), t('open', 2), t('request', 0), t('sent', 0)]), 2);
  const m = (id: string) => ({ id, mine: false, text: id, post: null, createdAt: '' });
  assert.deepEqual(addMessages([m('1'), m('2')], [m('2'), m('3')]).map((x) => x.id), ['1', '2', '3']);
});
