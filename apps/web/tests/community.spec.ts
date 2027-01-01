import { expect, test, type APIRequestContext } from '@playwright/test';
import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import type { Staff } from '@/server/admin/access';
import { cleanCommunityPhoto } from '@/server/community/api';
import { exportCommunity } from '@/server/community/account';
import { decideReport, photoForTeam, reportQueue } from '@/server/community/moderation';
import { block, follow, join, shownName } from '@/server/community/people';
import { comment, commentsOf, createPost, deleteComment, deletePost, getPost, listPosts, PostInput, report, ReportInput, showNow } from '@/server/community/posts';
import { scrub } from '@/server/community/text';
import { getDb } from '@/server/db';
import { communityPost, event, user } from '@/server/db/schema';
import { deleteAccount, purgeDeleted } from '@/server/me';
import { ownAddress } from './helpers';

// Community (ADR 0041): posts, stories, comments, follows, blocks and reports, on the server and through the public API.

const post = (x: Partial<Record<string, unknown>> = {}) => PostInput.parse({ kind: 'post', caption: 'Morning in Sheki', place: 'Sheki', ...x });

test('who sees what, contact details, reports, blocks and the team queue', async ({}, info) => {
  test.skip(info.project.name !== 'laptop', 'server rules: runs once');
  delete process.env.DATABASE_URL;
  const db = await getDb();
  const tag = `cm-${Date.now()}`;
  const ids = ['ann', 'bob', 'cem', 'dan', 'eva'].map((n) => `${n}-${tag}`);
  // Accounts a week old: only those count towards hiding a reported post.
  for (const id of ids) await db.insert(user).values({ id, name: id, email: `${id}@example.com`, emailVerified: true, createdAt: new Date(Date.now() - 7 * 864e5) });
  const [ann, bob, cem, dan, eva] = await Promise.all(ids.map((id, i) => join(db, id, { name: ['Ann Smith', 'Bob Lee', 'Cem Kaya', 'Dan Ito', 'Eva Roth'][i]!, home: '', languages: '', about: '' })));
  expect(ann!.name).toBe('Ann S.'); // others see the first name and initial only
  expect(shownName('Call +994 50 123 45 67 me@mail.com Kim')).toBe('Call K.'); // no numbers or emails in a name
  const v = (p: { userId: string }) => ({ id: p.userId });

  // Contact details never stay in what people write.
  expect(scrub('Write me at me@mail.com, +994 50 123 45 67, www.x.az or @ann_travels').text).toBe('Write me at [removed], [removed], [removed] or [removed]');

  const img = await sharp({ create: { width: 800, height: 600, channels: 3, background: '#7a9' } }).jpeg().toBuffer();
  const photo = await cleanCommunityPhoto(new Uint8Array(img));
  const open = await createPost(db, ann!, post({ caption: 'Call me on 050 123 45 67' }), [photo]);
  expect(open.removed).toBe(true);
  expect((await getPost(db, null, open.id)).post.caption).toBe('Call me on [removed]');

  // Followers only: a stranger and a visitor get "not found"; a follower sees it.
  const mine = await createPost(db, ann!, post({ audience: 'followers' }), []);
  await expect(getPost(db, v(bob!), mine.id)).rejects.toMatchObject({ status: 404 });
  await expect(getPost(db, null, mine.id)).rejects.toMatchObject({ status: 404 });
  await follow(db, bob!, ann!.handle, true);
  expect((await getPost(db, v(bob!), mine.id)).post.id).toBe(mine.id);
  // Only me, and held until I leave: nobody else, until "show now".
  const me = await createPost(db, ann!, post({ audience: 'me' }), []);
  await expect(getPost(db, v(bob!), me.id)).rejects.toMatchObject({ status: 404 });
  const held = await createPost(db, ann!, post({ showAfterLeaving: true }), []);
  await expect(getPost(db, null, held.id)).rejects.toMatchObject({ status: 404 });
  await showNow(db, ann!, held.id);
  expect((await getPost(db, null, held.id)).post.id).toBe(held.id);
  // A story needs a photo; nobody can comment on it.
  await expect(createPost(db, ann!, post({ kind: 'story' }), [])).rejects.toMatchObject({ status: 422, code: 'story_needs_photo' });

  // Only the writer deletes a post; a comment goes by its writer or the post's owner.
  await expect(deletePost(db, bob!, open.id)).rejects.toMatchObject({ status: 404 });
  const c1 = (await comment(db, bob!, open.id, 'Lovely, see instagram.com/bob')).comment;
  expect(c1.text).toBe('Lovely, see [removed]');
  await expect(deleteComment(db, cem!, c1.id)).rejects.toMatchObject({ status: 404 });
  await deleteComment(db, ann!, c1.id);
  expect((await commentsOf(db, null, open.id)).map((c) => c.c.id)).not.toContain(c1.id);

  // Reports: not your own; three different people hide the post until the team decides; who reported is not shown.
  const r = (who: typeof bob, alsoBlock = false) => report(db, who!, ReportInput.parse({ kind: 'post', id: open.id, reason: 'Spam or an advert', note: 'mail me x@y.com', alsoBlock }));
  await expect(report(db, ann!, ReportInput.parse({ kind: 'post', id: open.id, reason: 'Spam or an advert' }))).rejects.toMatchObject({ status: 422 });
  await r(bob);
  await r(bob); // the same person twice counts once
  await r(cem);
  expect((await getPost(db, null, open.id)).post.id).toBe(open.id);
  // A brand-new account does not count.
  const fresh = `new-${tag}`;
  await db.insert(user).values({ id: fresh, name: fresh, email: `${fresh}@example.com`, emailVerified: true });
  await report(db, await join(db, fresh, { name: 'New One', home: '', languages: '', about: '' }), ReportInput.parse({ kind: 'post', id: open.id, reason: 'Spam or an advert' }));
  expect((await getPost(db, null, open.id)).post.hiddenAt).toBeNull();
  await r(dan, true);
  await expect(getPost(db, v(eva!), open.id)).rejects.toMatchObject({ status: 404 });
  expect((await getPost(db, v(ann!), open.id)).post.hiddenAt).not.toBeNull(); // the writer still sees it, marked hidden
  // Dan also blocked Ann: neither sees the other's posts, and follows end.
  await expect(getPost(db, v(dan!), held.id)).rejects.toMatchObject({ status: 404 });
  await follow(db, ann!, dan!.handle, true).catch(() => null);
  expect((await listPosts(db, v(ann!), { authorId: dan!.userId })).items).toHaveLength(0);

  const queue = await reportQueue(db);
  const item = queue.find((q) => q.id === open.id)!;
  expect(item).toMatchObject({ kind: 'post', reports: 4, target: { hidden: true, text: 'Call me on [removed]' } });
  expect(item.notes.every((n) => !n.includes('@'))).toBe(true);
  expect(JSON.stringify(queue)).not.toMatch(new RegExp(`${bob!.userId}|${cem!.userId}|Bob|Cem`));
  // The team can open a photo of a reported post, and no other.
  const photoId = item.target.photos![0]!.url.split('/').pop()!;
  expect(await photoForTeam(db, photoId)).toMatch(/-s$/);

  const staff = { member: { id: `staff-${tag}` } } as unknown as Staff;
  await decideReport(db, staff, { kind: 'post', id: open.id, decision: 'keep' });
  expect((await getPost(db, v(eva!), open.id)).post.hiddenAt).toBeNull(); // kept: it shows again
  await expect(decideReport(db, staff, { kind: 'post', id: open.id, decision: 'remove' })).rejects.toMatchObject({ status: 409 });
  await report(db, eva!, ReportInput.parse({ kind: 'post', id: held.id, reason: 'False or misleading' }));
  await decideReport(db, staff, { kind: 'post', id: held.id, decision: 'remove' });
  await expect(getPost(db, v(eva!), held.id)).rejects.toMatchObject({ status: 404 });
  const rows = await db.select().from(event).where(eq(event.actor, `staff:staff-${tag}`));
  expect(rows.map((e) => e.type).sort()).toEqual(['community_report.kept', 'community_report.removed']);

  // Blocking from a profile: no follows either way.
  await follow(db, cem!, eva!.handle, true);
  await block(db, eva!, cem!.handle, true);
  await expect(follow(db, cem!, eva!.handle, true)).rejects.toMatchObject({ status: 404 });

  // Download my data has the community part; 30 days after deleting the account it is all gone, photos too.
  const data = await exportCommunity(db, ann!.userId);
  expect(data!.posts.length).toBeGreaterThanOrEqual(4);
  await deleteAccount(db, ann!.userId, new Date(Date.now() - 31 * 864e5));
  expect((await listPosts(db, null, { authorId: ann!.userId })).items).toHaveLength(0); // hidden while it can come back
  await purgeDeleted(db);
  expect(await db.select().from(communityPost).where(eq(communityPost.authorId, ann!.userId))).toHaveLength(0);
  expect(await exportCommunity(db, ann!.userId)).toBeNull();
});

async function signIn(request: APIRequestContext, email: string) {
  expect((await request.post('/api/auth/email-otp/send-verification-otp', { data: { email, type: 'sign-in' } })).status()).toBe(200);
  const res = await request.post('/api/auth/sign-in/email-otp', { data: { email, otp: '123456' } });
  expect(res.status(), await res.text()).toBe(200);
  return res.headers()['set-auth-token']!;
}
const key = () => `cm-${Math.random().toString(36).slice(2)}-${Date.now()}`;

test.describe('API', () => {
  test.skip(({ isMobile }) => isMobile, 'API tests run once');
  test.use({ extraHTTPHeaders: { 'x-forwarded-for': '198.51.100.140' } });

  test('anyone reads; writing needs an email sign-in; nobody touches another person’s posts', async ({ request, playwright, baseURL }) => {
    const feed = await (await request.get('/api/v1/community/feed')).json();
    expect(feed.items.length).toBeGreaterThan(0);
    const sample = feed.items.find((i: { author: { sample: boolean } }) => i.author.sample);
    expect(sample).toMatchObject({ url: expect.stringContaining('/community/post/') });
    expect(sample.photos[0]).toMatchObject({ url: expect.stringMatching(/^https?:\/\//), width: expect.any(Number) });
    expect((await request.post('/api/v1/community/posts', { data: { caption: 'x' } })).status()).toBe(401);

    const a = await signIn(request, `cm-a-${Date.now()}@example.com`);
    const other = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { 'x-forwarded-for': '198.51.100.141' } });
    await signIn(other, `cm-b-${Date.now()}@example.com`);
    // A name first: the account has none yet.
    const noName = await request.post('/api/v1/community/posts', { headers: { 'Idempotency-Key': key() }, data: { kind: 'post', caption: 'Hello', place: 'Baku' } });
    expect((await noName.json()).error.code).toBe('name_required');
    expect((await request.patch('/api/v1/community/me', { data: { name: 'Ann Smith', home: 'Lisbon', languages: 'English', about: '' } })).status()).toBe(200);
    expect((await other.patch('/api/v1/community/me', { data: { name: 'Bob Lee', home: '', languages: '', about: '' } })).status()).toBe(200);
    const k = key();
    const made = await request.post('/api/v1/community/posts', { headers: { 'Idempotency-Key': k, authorization: `Bearer ${a}` }, data: { kind: 'post', caption: 'Only friends', place: 'Baku', audience: 'followers' } });
    expect(made.status(), await made.text()).toBe(201);
    const { post } = await made.json();
    expect(post).toMatchObject({ mine: true, author: { name: 'Ann S.' } });

    expect((await other.get(`/api/v1/community/posts/${post.id}`)).status()).toBe(404);
    expect((await other.delete(`/api/v1/community/posts/${post.id}`)).status()).toBe(404);
    expect((await other.put(`/api/v1/community/posts/${post.id}/like`)).status()).toBe(404);
    expect((await other.post(`/api/v1/community/posts/${post.id}/comments`, { headers: { 'Idempotency-Key': key() }, data: { text: 'hi' } })).status()).toBe(404);
    expect((await playwright.request.newContext({ baseURL })).get(`/api/v1/community/posts/${post.id}`).then((r) => r.status())).resolves.toBe(404);
    // The team's queue is not for travellers.
    expect((await other.get('/api/v1/admin/community/reports')).status()).toBeGreaterThanOrEqual(401);

    expect((await request.delete(`/api/v1/community/posts/${post.id}`)).status()).toBe(200);
    expect((await request.get(`/api/v1/community/posts/${post.id}`)).status()).toBe(404);
    await other.dispose();
  });
});

test.describe('page', () => {
  ownAddress(test, 7);

  test('the community page is readable without an account, for people and agents', async ({ page, request }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/community');
    await expect(page.locator('#community h1')).toBeVisible();
    await expect(page.getByText('Design preview')).toHaveCount(0);
    await expect(page.locator('#community').getByText('Sample', { exact: true }).first()).toBeVisible();
    const ld = await page.locator('script[type="application/ld+json"]').allTextContents();
    expect(ld.join(' ')).toContain('SocialMediaPosting');
    const md = await request.get('/community', { headers: { accept: 'text/markdown' } });
    expect(md.headers()['content-type']).toContain('text/markdown');
    expect(await md.text()).toContain('Make the same plan');
    expect(errors).toEqual([]);
  });

  test('a traveller signs in on the page, joins, likes and comments', async ({ page }, info) => {
    await page.goto('/community#post-p-gabala');
    await page.locator('#post-p-gabala [data-like]').click();
    await page.fill('#c-sign-email', `cm-page-${info.project.name}-${Date.now()}@example.com`);
    await page.locator('#c-sign [data-c=go]').click();
    await page.fill('#c-sign-code', '123456');
    await page.locator('#c-sign [data-c=go]').click();
    await page.waitForLoadState('load');
    await page.evaluate(() => (location.hash = '#me'));
    await page.fill('#jn-name', 'Page Tester');
    await page.locator('#join-form [type=submit]').click();
    await expect(page).toHaveURL(/#me$/);
    await expect(page.locator('#me')).toContainText('Page T.');
    await page.evaluate(() => (location.hash = '#post-p-gabala'));
    const heart = page.locator('#post-p-gabala [data-like]');
    await heart.click();
    await expect(heart).toHaveAttribute('aria-pressed', 'true');
    await page.fill('#cm-p-gabala', 'Beautiful. Mail me at me@mail.com');
    await page.press('#cm-p-gabala', 'Enter');
    await expect(page.locator('#post-p-gabala .cms li').last()).toContainText('Beautiful. Mail me at [removed]');
    await page.reload();
    await expect(page.locator('#post-p-gabala [data-like]')).toHaveAttribute('aria-pressed', 'true');
  });
});
