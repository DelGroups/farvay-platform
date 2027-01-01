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
import { draft, townOfPlace } from '@/lib/chista-trip';
import { accept, activity, decline, messagesOf, reply, send, threads } from '@/server/community/messages';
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

test('messages: requests, accepting, deleting, blocks and who may read', async ({}, info) => {
  test.skip(info.project.name !== 'laptop', 'server rules: runs once');
  delete process.env.DATABASE_URL;
  const db = await getDb();
  const tag = `dm-${Date.now()}`;
  const ids = ['ada', 'ben', 'cal', 'dee'].map((n) => `${n}-${tag}`);
  for (const id of ids) await db.insert(user).values({ id, name: id, email: `${id}@example.com`, emailVerified: true });
  const [ada, ben, cal, dee] = await Promise.all(ids.map((id, i) => join(db, id, { name: ['Ada Lind', 'Ben Cole', 'Cal Park', 'Dee Moss'][i]!, home: '', languages: '', about: '' })));

  // Ben does not follow Ada: her first message is a request, contact details go, at most 3 until he accepts.
  const first = await send(db, ada!, { to: ben!.handle, text: 'Hi! +994 50 123 45 67 or ada@mail.com' });
  expect(first.thread.status).toBe('request');
  expect(first.message.text).toBe('Hi! [removed] or [removed]');
  await send(db, ada!, { to: ben!.handle, text: 'Two' });
  await send(db, ada!, { to: ben!.handle, text: 'Three' });
  await expect(send(db, ada!, { to: ben!.handle, text: 'Four' })).rejects.toMatchObject({ status: 429, code: 'wait_for_accept' });
  expect((await threads(db, ben!)).map((t) => t.state)).toEqual(['request']);
  expect((await threads(db, ada!)).map((t) => t.state)).toEqual(['sent']);
  // Reading a request does not tell Ada; a stranger cannot open it at all.
  await messagesOf(db, ben!, first.thread.id);
  expect((await threads(db, ada!))[0]!.unread).toBe(0);
  await expect(messagesOf(db, cal!, first.thread.id)).rejects.toMatchObject({ status: 404 });
  await expect(reply(db, cal!, first.thread.id, { text: 'hi' })).rejects.toMatchObject({ status: 404 });
  await expect(accept(db, ada!, first.thread.id)).rejects.toMatchObject({ status: 409 }); // only the receiver accepts

  await accept(db, ben!, first.thread.id);
  const open = await reply(db, ada!, first.thread.id, { text: 'Now: ada@mail.com' });
  expect(open.message.text).toBe('Now: ada@mail.com'); // accepted: words stay as written
  expect((await threads(db, ben!))[0]).toMatchObject({ state: 'open', unread: 1 });

  // Someone who follows you can write at once; replying to a request accepts it.
  await follow(db, cal!, dee!.handle, true);
  expect((await send(db, dee!, { to: cal!.handle, text: 'Hello Cal' })).thread.status).toBe('open');
  const r = await send(db, cal!, { to: ada!.handle, text: 'Hello Ada' });
  await reply(db, ada!, r.thread.id, { text: 'Hi Cal' });
  expect((await threads(db, cal!)).find((t) => t.thread.id === r.thread.id)!.state).toBe('open');

  // A deleted request is gone for the receiver; the sender is not told.
  const d = await send(db, dee!, { to: ada!.handle, text: 'Buy my tour' });
  await decline(db, ada!, d.thread.id);
  expect((await threads(db, ada!)).map((t) => t.thread.id)).not.toContain(d.thread.id);
  expect((await threads(db, dee!)).find((t) => t.thread.id === d.thread.id)!.state).toBe('sent');
  await expect(messagesOf(db, ada!, d.thread.id)).rejects.toMatchObject({ status: 404 });
  // If Ada later writes to Dee herself, the conversation opens again.
  const back = await send(db, ada!, { to: dee!.handle, text: 'Sorry, tell me more' });
  expect(back.thread.id).toBe(d.thread.id);
  expect((await threads(db, dee!)).find((t) => t.thread.id === d.thread.id)!.state).toBe('open');

  // Blocking hides the conversation from both sides.
  await block(db, ben!, ada!.handle, true);
  expect((await threads(db, ada!)).map((t) => t.thread.id)).not.toContain(first.thread.id);
  await expect(messagesOf(db, ben!, first.thread.id)).rejects.toMatchObject({ status: 404 });
  await expect(send(db, ada!, { to: ben!.handle, text: 'Hello?' })).rejects.toMatchObject({ status: 404 });

  // Activity: new followers and message requests.
  const act = await activity(db, dee!);
  expect(act.map((a) => a.kind)).toContain('follow');
});

async function signIn(request: APIRequestContext, email: string) {
  expect((await request.post('/api/auth/email-otp/send-verification-otp', { data: { email, type: 'sign-in' } })).status()).toBe(200);
  const res = await request.post('/api/auth/sign-in/email-otp', { data: { email, otp: '123456' } });
  expect(res.status(), await res.text()).toBe(200);
  return res.headers()['set-auth-token']!;
}
const key = () => `cm-${Math.random().toString(36).slice(2)}-${Date.now()}`;

test('Chista builds a trip from a post with the planner’s prices', () => {
  expect(townOfPlace('Gabala')).toBe('gabala');
  expect(townOfPlace('Khinalig, Quba')).toBe('quba');
  expect(townOfPlace('No place')).toBeNull();
  const d = draft({ town: 'gabala', day: '2027-02-06', adults: 2, kids: 0, nights: 1 });
  // Car 211 km -> max(28, round(211 x 0.18) x 5) = 190 each way; comfortable room 150; cable cars 20 x 2.
  expect(d.rows.map((r) => r.amount)).toEqual([190, 150, 40, 190]);
  expect(d.total).toBe(570);
  expect(d.planUrl).toBe('/plan#plan--2027-02-06--2a0k--baku0m-gabala1m-baku0m');
  const more = draft({ town: 'gabala', day: '2027-02-06', adults: 2, kids: 2, nights: 1, extra: true, cheaper: true, share: true });
  expect(more.towns).toEqual(['Baku', 'Gabala', 'Sheki', 'Baku']);
  expect(more.planUrl).toContain('--2a2k--baku0l-gabala1l-sheki1l-baku0l');
  expect(more.rows[0]!.amount).toBe(Math.round((190 * 4) / 6)); // shared with 2 more
  const baku = draft({ town: 'baku', day: '2027-02-06', adults: 1, kids: 0, nights: 2 });
  expect(baku.rows.some((r) => r.what.startsWith('Car'))).toBe(false);
});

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

    // Chista's draft from a post: anyone who may see the post; nothing for posts with their own button or hidden from you.
    const plan = await request.get('/api/v1/community/posts/p-gabala/plan?adults=2&nights=2');
    expect(plan.status(), await plan.text()).toBe(200);
    expect(await plan.json()).toMatchObject({ town: 'gabala', days: 3, estimate: true, planUrl: expect.stringContaining('/plan#plan--') });
    expect((await request.get('/api/v1/community/posts/p-sheki/plan')).status()).toBe(404);
    expect((await request.get('/api/v1/community/posts/p-gabala/plan?adults=9')).status()).toBe(422);

    // A conversation is only for its two people.
    const bob = (await (await other.get('/api/v1/community/me')).json()).person.handle;
    const dm = await request.post('/api/v1/community/threads', { headers: { 'Idempotency-Key': key() }, data: { to: bob, text: 'Hello Bob' } });
    expect(dm.status(), await dm.text()).toBe(201);
    const tid = (await dm.json()).thread.id;
    expect((await (await other.get(`/api/v1/community/threads/${tid}`)).json()).state).toBe('request');
    const third = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { 'x-forwarded-for': '198.51.100.142' } });
    await signIn(third, `cm-c-${Date.now()}@example.com`);
    await third.patch('/api/v1/community/me', { data: { name: 'Cem Kaya', home: '', languages: '', about: '' } });
    expect((await third.get(`/api/v1/community/threads/${tid}`)).status()).toBe(404);
    expect((await third.post(`/api/v1/community/threads/${tid}/messages`, { headers: { 'Idempotency-Key': key() }, data: { text: 'x' } })).status()).toBe(404);
    expect((await third.post(`/api/v1/community/threads/${tid}/accept`)).status()).toBe(404);
    expect((await (await playwright.request.newContext({ baseURL })).get(`/api/v1/community/threads/${tid}`)).status()).toBe(401);
    await third.dispose();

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

  test('Plan this with Chista: three questions, a draft with an estimate, and the plan it opens', async ({ page }) => {
    await page.goto('/community#post-p-gabala');
    await page.locator('#chista-ask-p-gabala').getByRole('button', { name: 'What does it cost?' }).click();
    await expect(page.locator('#chista-ask-p-gabala [data-ans="1"]')).toContainText('AZN');
    await page.locator('#post-p-gabala').getByRole('link', { name: 'Plan this with Chista' }).click();
    await expect(page.locator('#chista-p-gabala h1')).toHaveText('Your trip to Gabala');
    await page.locator('#chista-p-gabala').getByLabel('Who is going?').selectOption('2a2k');
    await page.locator('#chista-p-gabala').getByRole('button', { name: 'Build my trip' }).click();
    const out = page.locator('#cho-p-gabala');
    await expect(out.locator('[data-chtot]')).toContainText('AZN');
    await out.getByRole('button', { name: 'Add Sheki' }).click();
    await expect(out.locator('[data-chway]')).toContainText('Sheki');
    await expect(out.getByRole('link', { name: 'Open this plan' })).toHaveAttribute('href', /\/plan#plan--\d{4}-\d{2}-\d{2}--2a2k--baku0m-gabala1m-sheki1m-baku0m/);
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
