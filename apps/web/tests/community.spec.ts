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
import { answer, ask, asksForMe, checkIdentity, groupOf, groupSay, leaveGroup, lookAround, matchesFor, mySharing, turnOff, turnOn } from '@/server/community/sharing';
import { cancelBooking } from '@/server/transfers/service';
import { askDrivers, checkDeadline, groupOffers, partsBySeats, paySeat, pickOffer, seatsOf, settleSeat } from '@/server/community/sharing-book';
import { getDb } from '@/server/db';
import { booking, offer, transferRequest, communityPost, communityProfile, event, shareGroup, shareSeat, user } from '@/server/db/schema';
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

test('trip sharing: who matches, the identity check, everyone says yes, leaving', async ({}, info) => {
  test.skip(info.project.name !== 'laptop', 'server rules: runs once');
  delete process.env.DATABASE_URL;
  const db = await getDb();
  const tag = `sh-${Date.now()}`;
  const ids = ['ana', 'bo', 'cy', 'di', 'ed'].map((n) => `${n}-${tag}`);
  for (const id of ids) await db.insert(user).values({ id, name: id, email: `${id}@example.com`, emailVerified: true });
  let [ana, bo, cy, di, ed] = (await Promise.all(ids.map((id, i) => join(db, id, { name: ['Ana Ray', 'Bo Lund', 'Cy Vega', 'Di Holm', 'Ed Park'][i]!, home: '', languages: 'English', about: '' }))))!;
  const now = new Date();
  const day = new Date(now.getTime() + 40 * 864e5).toISOString().slice(0, 10);
  const next = new Date(now.getTime() + 41 * 864e5).toISOString().slice(0, 10);
  const base = { what: 'car' as const, from: 'baku', to: 'gabala', day, flexible: false, people: 1, bags: { small: 0, medium: 1, large: 0 }, area: 'City centre area', leaveFrom: '08:00', leaveTo: '10:00', language: null };

  // The rules on the form.
  await expect(turnOn(db, ana!, { ...base, to: 'baku' })).rejects.toMatchObject({ code: 'same_place' });
  await expect(turnOn(db, ana!, { ...base, day: now.toISOString().slice(0, 10) })).rejects.toMatchObject({ code: 'day_passed' });
  await expect(turnOn(db, ana!, { ...base, leaveTo: '07:00' })).rejects.toMatchObject({ code: 'bad_window' });
  await expect(turnOn(db, ana!, { ...base, people: 7, bags: { small: 0, medium: 0, large: 6 } })).rejects.toMatchObject({ code: 'too_big' });

  const a = await turnOn(db, ana!, { ...base, people: 2 });
  const b = await turnOn(db, bo!, { ...base, leaveFrom: '09:00', leaveTo: '11:00' }); // overlaps one hour
  const c = await turnOn(db, cy!, { ...base, leaveFrom: '09:30', leaveTo: '12:00' }); // overlaps Ana by 30 minutes only
  const d = await turnOn(db, di!, { ...base, day: next, flexible: true }); // the next day, flexible
  const e = await turnOn(db, ed!, { ...base, people: 3, bags: { small: 0, medium: 0, large: 5 } }); // with Ana: more than a van takes
  const m = await matchesFor(db, ana!, a.id);
  expect(m.map((x) => x.target.id)).toEqual([b.id]);
  expect(m[0]!.est.part).toBeLessThan(m[0]!.est.alone);
  // Di is flexible; Ana is not: no match. Once Ana is flexible too, they match.
  const a2 = await turnOn(db, ana!, { ...base, flexible: true, area: 'Old City area' });
  expect((await matchesFor(db, ana!, a2.id)).map((x) => x.target.id)).toContain(d.id);
  // Someone else's sharing is not yours to read.
  await expect(matchesFor(db, bo!, a.id)).rejects.toMatchObject({ status: 404 });
  // The public look: a count and an estimate, no names.
  const look = await lookAround(db, { from: 'baku', to: 'gabala', day, people: 1 });
  expect(look.travellers).toBeGreaterThanOrEqual(4);
  expect(JSON.stringify(look)).not.toContain('Ana');

  // A request needs the identity check first.
  await expect(ask(db, ana!, a.id, { target: b.id, message: '' })).rejects.toMatchObject({ status: 403, code: 'identity_check_needed' });
  await expect(checkIdentity(db, ana!, false)).rejects.toMatchObject({ code: 'adult_only' });
  await checkIdentity(db, ana!, true);
  const fresh = async (id: string) => (await db.select().from(communityProfile).where(eq(communityProfile.userId, id)))[0]!;
  ana = await fresh(ana!.userId);
  const s1 = await ask(db, ana!, a.id, { target: b.id, message: 'Hi Bo, call me +994 50 111 22 33' });
  expect(s1.ask.message).toBe('Hi Bo, call me [removed]');
  await expect(ask(db, ana!, a.id, { target: b.id, message: '' })).rejects.toMatchObject({ code: 'already_asked' });
  await expect(ask(db, ana!, a.id, { target: c.id, message: '' })).rejects.toMatchObject({ status: 404 }); // not a match
  // Bo sees it and says yes: the group opens with both of them.
  const waiting = await asksForMe(db, bo!);
  expect(waiting.map((w) => w.ask.id)).toEqual([s1.ask.id]);
  await expect(answer(db, cy!, s1.ask.id, true)).rejects.toMatchObject({ status: 404 });
  expect((await answer(db, bo!, s1.ask.id, true)).status).toBe('yes');
  const mine = (await mySharing(db, ana!)).find((x) => x.intent.id === a.id)!;
  expect(mine.groupId).toBeTruthy();
  const g = await groupOf(db, bo!, mine.groupId!);
  expect(g.people).toBe(3);
  expect(g.est!.part).toBeLessThan(g.est!.alone);
  await expect(groupOf(db, cy!, mine.groupId!)).rejects.toMatchObject({ status: 404 });
  await expect(groupSay(db, cy!, mine.groupId!, 'hi')).rejects.toMatchObject({ status: 404 });
  expect((await groupSay(db, bo!, mine.groupId!, 'See you at 9, bo@mail.com')).message.text).toBe('See you at 9, [removed]');
  // A block inside the group stops the chat between them.
  await block(db, ana!, bo!.handle, true);
  await expect(groupSay(db, bo!, mine.groupId!, 'hello?')).rejects.toMatchObject({ status: 403 });
  expect((await groupOf(db, ana!, mine.groupId!)).messages).toHaveLength(0);
  await block(db, ana!, bo!.handle, false);

  // A third traveller needs a yes from both; one no ends it, and the asker is not told who.
  await checkIdentity(db, di!, true);
  di = await fresh(di!.userId);
  const d2 = await turnOn(db, di!, { ...base, leaveFrom: '09:00', leaveTo: '10:30' });
  const r3 = await ask(db, di!, d2.id, { target: a.id, message: '' });
  expect((await answer(db, ana!, r3.ask.id, true)).status).toBe('waiting');
  expect((await answer(db, bo!, r3.ask.id, false)).status).toBe('no');
  await expect(answer(db, ana!, r3.ask.id, true)).rejects.toMatchObject({ code: 'request_closed' });

  // Leaving: with one member left the group ends; turning sharing off withdraws waiting requests.
  await leaveGroup(db, bo!, mine.groupId!);
  await expect(groupOf(db, ana!, mine.groupId!)).rejects.toMatchObject({ status: 404 });
  const r4 = await ask(db, di!, d2.id, { target: b.id, message: '' });
  await turnOff(db, bo!, b.id);
  expect((await asksForMe(db, bo!)).map((w) => w.ask.id)).not.toContain(r4.ask.id);
  // Blocked people never match.
  expect((await matchesFor(db, di!, d2.id)).map((x) => x.target.id)).toContain(c.id);
  await block(db, cy!, di!.handle, true);
  expect((await matchesFor(db, di!, d2.id)).map((x) => x.target.id)).not.toContain(c.id);
  expect(e.people).toBe(3);
  // Every step is in the event log.
  const ev = await db.select().from(event).where(eq(event.entityId, s1.ask.id));
  expect(ev.map((x) => x.type)).toEqual(expect.arrayContaining(['share_ask.sent', 'share_ask.vote_yes', 'share_ask.yes']));
});

test('trip sharing booking: one request, the opener picks, each pays their part, deadlines and leaving', async ({}, info) => {
  test.skip(info.project.name !== 'laptop', 'server rules: runs once');
  delete process.env.DATABASE_URL;
  const db = await getDb();
  const tag = `sb-${Date.now()}`;
  const ids = ['ann', 'ben', 'cat'].map((n) => `${n}-${tag}`);
  for (const id of ids) await db.insert(user).values({ id, name: id, email: `${id}@example.com`, emailVerified: true });
  let [ann, ben, cat] = (await Promise.all(ids.map((id, i) => join(db, id, { name: ['Ann Moe', 'Ben Aho', 'Cat Lee'][i]!, home: '', languages: 'English', about: '' }))))!;
  for (const p of [ann, ben]) await checkIdentity(db, p!, true);
  const fresh = async (id: string) => (await db.select().from(communityProfile).where(eq(communityProfile.userId, id)))[0]!;
  ann = await fresh(ann!.userId);
  ben = await fresh(ben!.userId);
  const now = new Date();
  const dayAt = (n: number) => new Date(now.getTime() + n * 864e5).toISOString().slice(0, 10);
  const base = { what: 'car' as const, from: 'baku', to: 'gabala', flexible: false, bags: { small: 0, medium: 1, large: 0 }, area: 'City centre area', leaveFrom: '08:00', leaveTo: '10:00', language: null };
  const together = async (day: string) => {
    const a = await turnOn(db, ann!, { ...base, day, people: 2 });
    const b = await turnOn(db, ben!, { ...base, day, people: 1 });
    const r = await ask(db, ann!, a.id, { target: b.id, message: '' });
    expect((await answer(db, ben!, r.ask.id, true)).status).toBe('yes');
    return (await mySharing(db, ann!)).find((x) => x.intent.id === a.id)!.groupId!;
  };

  expect(partsBySeats(15000, [2, 1])).toEqual([10000, 5000]);
  expect(partsBySeats(10000, [1, 1, 1])).toEqual([3400, 3300, 3300]);

  // 1. Only the one who opened the trip first asks; one request for everyone; outsiders see nothing.
  const gid = await together(dayAt(30));
  await expect(askDrivers(db, ben!, gid, now)).rejects.toMatchObject({ status: 403, code: 'opener_only' });
  const asked = await askDrivers(db, ann!, gid, now);
  expect(asked.requestId).toBeTruthy();
  expect((await db.select().from(shareGroup).where(eq(shareGroup.id, gid)))[0]!.status).toBe('asking');
  await expect(groupOffers(db, cat!, gid, now)).rejects.toMatchObject({ status: 404 });
  const later = new Date(now.getTime() + 3 * 3600_000);
  const offers = await groupOffers(db, ben!, gid, later);
  expect(offers.length).toBeGreaterThan(0);
  const o = offers[0]!;
  expect(o.yourPartMinor).toBe(partsBySeats(o.offer.totalMinor, [2, 1])[1]);
  // Ben may pick only 12 hours after asking; Ann picks now.
  await expect(pickOffer(db, ben!, gid, o.offer.id, later)).rejects.toMatchObject({ code: 'opener_picks' });
  await expect(pickOffer(db, cat!, gid, o.offer.id, later)).rejects.toMatchObject({ status: 404 });
  const picked = await pickOffer(db, ann!, gid, o.offer.id, later);
  expect(picked.payBy.getTime()).toBeLessThanOrEqual(later.getTime() + 12 * 3600_000);
  const seats = await seatsOf(db, gid);
  expect(seats.map((x) => x.amountMinor).reduce((x, y) => x + y, 0)).toBe(o.offer.totalMinor);
  // Each pays their own part; nobody can pay or open another's.
  const pa = await paySeat(db, ann!, gid, later);
  expect(pa.continueUrl).toBe(`/pay/sandbox/seat/${pa.seat.id}`);
  await expect(paySeat(db, cat!, gid, later)).rejects.toMatchObject({ status: 404 });
  expect((await settleSeat(db, pa.seat.id, 'succeeded', later)).status).toBe('held');
  expect((await db.select().from(shareGroup).where(eq(shareGroup.id, gid)))[0]!.status).toBe('picked');
  const pb = await paySeat(db, ben!, gid, later);
  expect((await settleSeat(db, pb.seat.id, 'failed', later)).status).toBe('due');
  expect((await settleSeat(db, pb.seat.id, 'succeeded', later)).status).toBe('charged');
  // Every part held: the car is booked once, in the opener's name, and paid.
  const g = (await db.select().from(shareGroup).where(eq(shareGroup.id, gid)))[0]!;
  expect(g.status).toBe('booked');
  const bk = (await db.select().from(booking).where(eq(booking.id, g.bookingId!)))[0]!;
  expect(bk.status).toBe('paid');
  expect(bk.customerId).toBe(ann!.userId);
  expect((await seatsOf(db, gid)).every((x) => x.status === 'charged')).toBe(true);
  // The opener cannot cancel the shared car alone and take the whole refund.
  await expect(cancelBooking(db, ann!.userId, g.bookingId!, later)).rejects.toMatchObject({ status: 409, code: 'shared_booking' });
  // Leaving a booked car gives the seat up; the car stays booked for the others.
  await leaveGroup(db, ben!, gid);
  expect((await seatsOf(db, gid)).find((x) => x.userId === ben!.userId)!.status).toBe('given_up');
  expect((await db.select().from(shareGroup).where(eq(shareGroup.id, gid)))[0]!.status).toBe('booked');
  // A booked group takes nobody new.
  await checkIdentity(db, cat!, true);
  cat = await fresh(cat!.userId);
  const c = await turnOn(db, cat!, { ...base, day: dayAt(30), people: 1 });
  const annIntent = (await mySharing(db, ann!)).find((x) => x.groupId === gid)!.intent.id;
  expect((await matchesFor(db, cat!, c.id)).map((x) => x.target.id)).not.toContain(annIntent); // Ben left, so he alone may match
  await turnOff(db, cat!, c.id);

  // 2. Whoever has not paid by the deadline leaves; the holds are let go; with one left the group ends.
  const g2 = await together(dayAt(31));
  // Two quick taps send one request only.
  const [t1, t2] = await Promise.all([askDrivers(db, ann!, g2, now), askDrivers(db, ann!, g2, now)]);
  expect(t2.requestId ?? t1.requestId).toBeTruthy();
  expect((await db.select().from(transferRequest).where(eq(transferRequest.customerId, ann!.userId))).length).toBe(2); // group 1 and group 2
  const o2 = (await groupOffers(db, ann!, g2, later))[0]!;
  const p2 = await pickOffer(db, ann!, g2, o2.offer.id, later);
  const s2 = await paySeat(db, ann!, g2, later);
  await settleSeat(db, s2.seat.id, 'succeeded', later);
  await checkDeadline(db, g2, new Date(p2.payBy.getTime() + 1000));
  expect((await db.select().from(shareGroup).where(eq(shareGroup.id, g2)))[0]!.status).toBe('ended');
  const ev2 = await db.select().from(event).where(eq(event.entityId, s2.seat.id));
  expect(ev2.map((x) => x.type)).toEqual(expect.arrayContaining(['share_seat.due', 'share_seat.held', 'share_seat.released']));

  // 3. Leaving while the others pay lets every hold go, and the group picks again.
  const g3 = await together(dayAt(32));
  const cat3 = await turnOn(db, cat!, { ...base, day: dayAt(32), people: 1, leaveFrom: '09:00', leaveTo: '10:00' });
  const r3 = await ask(db, cat!, cat3.id, { target: (await mySharing(db, ann!)).find((x) => x.groupId === g3)!.intent.id, message: '' });
  await answer(db, ann!, r3.ask.id, true);
  expect((await answer(db, ben!, r3.ask.id, true)).status).toBe('yes');
  await askDrivers(db, ann!, g3, now);
  const o3 = (await groupOffers(db, ann!, g3, later))[0]!;
  await pickOffer(db, ann!, g3, o3.offer.id, later);
  const s3 = await paySeat(db, ann!, g3, later);
  await settleSeat(db, s3.seat.id, 'succeeded', later);
  await leaveGroup(db, cat!, g3);
  const g3row = (await db.select().from(shareGroup).where(eq(shareGroup.id, g3)))[0]!;
  expect(g3row.status).toBe('asking');
  expect(g3row.offerId).toBeNull();
  expect((await db.select().from(event).where(eq(event.entityId, s3.seat.id))).map((x) => x.type)).toContain('share_seat.released');
  // The new price for two is shown to pick again.
  expect((await groupOffers(db, ben!, g3, later)).length).toBeGreaterThan(0);
  // 4. The offer goes while they pay: nothing is booked or charged, every hold is let go, and they pick again.
  const o4 = (await groupOffers(db, ann!, g3, later))[0]!;
  await pickOffer(db, ann!, g3, o4.offer.id, later);
  const a4 = await paySeat(db, ann!, g3, later);
  await settleSeat(db, a4.seat.id, 'succeeded', later);
  await db.update(offer).set({ status: 'withdrawn' }).where(eq(offer.id, o4.offer.id));
  const b4 = await paySeat(db, ben!, g3, later);
  expect((await settleSeat(db, b4.seat.id, 'succeeded', later)).status).toBe('released');
  const g4row = (await db.select().from(shareGroup).where(eq(shareGroup.id, g3)))[0]!;
  expect(g4row).toMatchObject({ status: 'asking', offerId: null, bookingId: null });
  expect((await db.select().from(booking).where(eq(booking.offerId, o4.offer.id))).filter((x) => x.status === 'paid')).toHaveLength(0);
  // 5. A booking that stopped halfway (the server died after every part was held) is finished or undone on the
  //    next read after 5 minutes (here the offer is still there, so the car is booked).
  const o5 = (await groupOffers(db, ann!, g3, later))[0]!;
  await pickOffer(db, ann!, g3, o5.offer.id, later);
  for (const who of [ann!, ben!]) {
    const s = await paySeat(db, who, g3, later);
    await db.update(shareSeat).set({ status: 'held', heldAt: later }).where(eq(shareSeat.id, s.seat.id));
  }
  await db.update(shareGroup).set({ status: 'booking' }).where(eq(shareGroup.id, g3));
  await db.insert(event).values({ id: `ev-${tag}-stuck`, entity: 'share_group', entityId: g3, type: 'share_group.booking', actor: 'system', data: {}, at: later });
  await checkDeadline(db, g3, new Date(later.getTime() + 60_000)); // too soon: left alone
  expect((await db.select().from(shareGroup).where(eq(shareGroup.id, g3)))[0]!.status).toBe('booking');
  await checkDeadline(db, g3, new Date(later.getTime() + 6 * 60_000));
  const g5 = (await db.select().from(shareGroup).where(eq(shareGroup.id, g3)))[0]!;
  expect(g5.status).toBe('booked'); // the offer was still there: the stopped booking is finished
  // Their export lists their parts.
  expect((await exportCommunity(db, ann!.userId))!.sharedCarParts.length).toBeGreaterThanOrEqual(3);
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
  test('a photo with its place in it (GPS) is stored with nothing but the picture', async ({ playwright, baseURL }) => {
    const ctx = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { 'x-forwarded-for': '198.51.100.160' } });
    await signIn(ctx, `gps-${Date.now()}@example.com`);
    await ctx.patch('/api/v1/community/me', { data: { name: 'Gus Pine', home: '', languages: '', about: '' } });
    // A phone photo: camera and the spot where it was taken, in its EXIF.
    const jpeg = await sharp({ create: { width: 900, height: 700, channels: 3, background: '#58a' } })
      .withExif({ IFD0: { Make: 'PhoneMaker', Model: 'Phone 15' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '40/1 22/1 0/1', GPSLongitudeRef: 'E', GPSLongitude: '49/1 50/1 0/1' } })
      .jpeg()
      .toBuffer();
    const before = await sharp(jpeg).metadata();
    expect(before.exif?.toString('latin1')).toContain('PhoneMaker');
    const made = await ctx.post('/api/v1/community/posts', {
      headers: { 'Idempotency-Key': key() },
      multipart: { kind: 'post', caption: 'Morning light', place: 'Sheki', photos: { name: 'p.jpg', mimeType: 'image/jpeg', buffer: jpeg } },
    });
    expect(made.status(), await made.text()).toBe(201);
    const odd = await ctx.post('/api/v1/community/posts', { headers: { 'Idempotency-Key': key() }, multipart: { caption: 'x', city: 'atlantis' } });
    expect((await odd.json()).error.code).toBe('bad_city');
    const got = await (await ctx.get(`/api/v1/community/posts/${(await made.json()).post.id}`)).json();
    for (const url of [got.post.photos[0].url, got.post.photos[0].small ?? got.post.photos[0].url]) {
      const bytes = await (await ctx.get(url)).body();
      const meta = await sharp(bytes).metadata();
      expect(meta.format).toBe('webp');
      expect(meta.exif).toBeUndefined();
      expect(bytes.toString('latin1')).not.toMatch(/PhoneMaker|GPS/);
    }
    await ctx.dispose();
  });

  test('trip sharing: a public look with no names; only the group’s own people read its chat', async ({ request, playwright, baseURL }) => {
    const day = '2027-02-06';
    const look = await request.get(`/api/v1/community/sharing/find?from=baku&to=shahdag&day=${day}&people=1`);
    expect(look.status(), await look.text()).toBe(200);
    const lj = await look.json();
    expect(lj.travellers).toBeGreaterThanOrEqual(2);
    expect(JSON.stringify(lj)).not.toMatch(/Mariam|Jonas/);
    const body = { from: 'baku', to: 'shahdag', day, flexible: false, people: 1, bags: { small: 0, medium: 1, large: 0 }, area: 'Old City area', leaveFrom: '08:00', leaveTo: '10:00', language: null };
    expect((await request.post('/api/v1/community/sharing', { headers: { 'Idempotency-Key': key() }, data: body })).status()).toBe(401);

    const ctx = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { 'x-forwarded-for': '198.51.100.150' } });
    await signIn(ctx, `sh-a-${Date.now()}@example.com`);
    await ctx.patch('/api/v1/community/me', { data: { name: 'Sara Moor', home: '', languages: 'English', about: '' } });
    const on = await ctx.post('/api/v1/community/sharing', { headers: { 'Idempotency-Key': key() }, data: body });
    expect(on.status(), await on.text()).toBe(201);
    const id = (await on.json()).sharing.id;
    // Sharing stays inside one city; a city we don't serve is refused.
    const elsewhere = await ctx.post('/api/v1/community/sharing', { headers: { 'Idempotency-Key': key() }, data: { ...body, city: 'atlantis' } });
    expect((await elsewhere.json()).error.code).toBe('city_not_served');
    expect((await (await request.get(`/api/v1/community/sharing/find?from=baku&to=shahdag&day=${day}&city=atlantis`)).json()).error.code).toBe('city_not_served');
    const m = await (await ctx.get(`/api/v1/community/sharing/${id}/matches`)).json();
    const sample = m.items.find((x: { travellers: { person: { sample: boolean } }[] }) => x.travellers.every((t) => t.person.sample));
    expect(sample, JSON.stringify(m)).toBeTruthy();
    expect(sample.estimate.together).toBeLessThan(sample.estimate.alone);
    // The identity check comes first; sample travellers then say yes at once.
    const first = await ctx.post(`/api/v1/community/sharing/${id}/asks`, { headers: { 'Idempotency-Key': key() }, data: { target: sample.target, message: 'Hello!' } });
    expect((await first.json()).error.code).toBe('identity_check_needed');
    expect((await ctx.post('/api/v1/community/me/identity', { data: { adult: true } })).status()).toBe(200);
    const asked = await ctx.post(`/api/v1/community/sharing/${id}/asks`, { headers: { 'Idempotency-Key': key() }, data: { target: sample.target, message: 'Hello!' } });
    expect(asked.status(), await asked.text()).toBe(201);
    expect(await asked.json()).toMatchObject({ sample: true, ask: { status: 'yes' } });
    const list = await (await ctx.get('/api/v1/community/sharing')).json();
    const gid = list.items.find((x: { id: string }) => x.id === id).group;
    expect(gid).toBeTruthy();
    expect((await ctx.post(`/api/v1/community/sharing/groups/${gid}/messages`, { headers: { 'Idempotency-Key': key() }, data: { text: 'See you at 8' } })).status()).toBe(201);
    const g = await (await ctx.get(`/api/v1/community/sharing/groups/${gid}`)).json();
    expect(g.travellers.length).toBeGreaterThanOrEqual(3);
    expect(g.messages.at(-1)).toMatchObject({ mine: true, text: 'See you at 8' });
    // Booking: the sample travellers never act, so the first real traveller asks our drivers and picks.
    expect(g).toMatchObject({ status: 'open', opener: true, offers: [], parts: [] });
    const dr = await ctx.post(`/api/v1/community/sharing/groups/${gid}/drivers`);
    expect(dr.status(), await dr.text()).toBe(200);
    let offers: { id: string; yourPartMinor: number; totalMinor: number }[] = [];
    await expect(async () => {
      offers = (await (await ctx.get(`/api/v1/community/sharing/groups/${gid}`)).json()).offers;
      expect(offers.length).toBeGreaterThan(0);
    }).toPass({ timeout: 10_000 });
    expect(offers[0]!.yourPartMinor).toBeLessThan(offers[0]!.totalMinor);
    // The sample people go on in a fresh group, so the next visitor can still try sharing with them.
    const again = await (await request.get(`/api/v1/community/sharing/find?from=baku&to=shahdag&day=${day}&people=1`)).json();
    expect(again.travellers).toBeGreaterThanOrEqual(2);
    const pk = await ctx.post(`/api/v1/community/sharing/groups/${gid}/pick`, { data: { offer: offers[0]!.id } });
    expect(pk.status(), await pk.text()).toBe(200);
    const pay = await (await ctx.post(`/api/v1/community/sharing/groups/${gid}/pay`)).json();
    expect(pay.continueUrl).toMatch(/^\/pay\/sandbox\/seat\//);
    expect(pay.seat).toMatchObject({ status: 'due', amountMinor: offers[0]!.yourPartMinor });

    // Someone else: no group, no chat, no turning your sharing off. Signed out: nothing.
    const other = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { 'x-forwarded-for': '198.51.100.151' } });
    await signIn(other, `sh-b-${Date.now()}@example.com`);
    await other.patch('/api/v1/community/me', { data: { name: 'Tom Reed', home: '', languages: '', about: '' } });
    expect((await other.get(`/api/v1/community/sharing/groups/${gid}`)).status()).toBe(404);
    expect((await other.post(`/api/v1/community/sharing/groups/${gid}/messages`, { headers: { 'Idempotency-Key': key() }, data: { text: 'x' } })).status()).toBe(404);
    expect((await other.delete(`/api/v1/community/sharing/${id}`)).status()).toBe(404);
    expect((await other.get(`/api/v1/community/sharing/${id}/matches`)).status()).toBe(404);
    for (const step of ['drivers', 'pay']) expect((await other.post(`/api/v1/community/sharing/groups/${gid}/${step}`)).status()).toBe(404);
    expect((await other.post(`/api/v1/community/sharing/groups/${gid}/pick`, { data: { offer: offers[0]!.id } })).status()).toBe(404);
    expect((await other.get(pay.continueUrl)).status()).toBe(404);
    const anon = await playwright.request.newContext({ baseURL });
    expect((await anon.get(`/api/v1/community/sharing/groups/${gid}`)).status()).toBe(401);
    expect((await anon.get('/api/v1/community/sharing/asks')).status()).toBe(401);
    expect((await anon.post(`/api/v1/community/sharing/groups/${gid}/pay`)).status()).toBe(401);
    expect((await anon.get(pay.continueUrl)).status()).toBe(404);
    await anon.dispose();
    await other.dispose();

    // The test gateway page holds my part; the sample parts count as held, so the car is booked.
    const gate = await ctx.get(pay.continueUrl);
    expect(gate.status()).toBe(200);
    expect(await gate.text()).toContain('Test payment, no real money');
    expect((await ctx.post(pay.continueUrl, { form: { outcome: 'succeeded' }, maxRedirects: 0 })).status()).toBe(303);
    const booked = await (await ctx.get(`/api/v1/community/sharing/groups/${gid}`)).json();
    expect(booked.status).toBe('booked');
    expect(booked.booking.ref).toBeTruthy();
    expect(booked.parts.find((p: { mine: boolean }) => p.mine).status).toBe('charged');

    // Leave (the seat is given up), then turn sharing off.
    expect((await ctx.delete(`/api/v1/community/sharing/groups/${gid}`)).status()).toBe(200);
    expect((await ctx.delete(`/api/v1/community/sharing/${id}`)).status()).toBe(200);
    await ctx.dispose();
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

  test('the top menu is the same as on the other pages, and the social part is called Lobby', async ({ page, isMobile }) => {
    test.skip(isMobile, 'the top menu shows on wide screens');
    const bar = async (path: string) => {
      await page.goto(path);
      return page.locator('#bar nav a:visible, #bar nav button:visible').evaluateAll((xs) => xs.map((x) => ({ t: x.textContent!.trim(), x: x.getBoundingClientRect().x })));
    };
    const plan = await bar('/plan');
    expect(plan.map((a) => a.t)).toContain('Lobby');
    const here = await bar('/community');
    expect(here.map((a) => a.t)).toEqual(plan.map((a) => a.t));
    // Same place, give or take the width of a letter where the fallback font differs (the currency menu sits there elsewhere).
    here.forEach((a, i) => expect(Math.abs(a.x - plan[i]!.x)).toBeLessThan(8));
    await expect(page.locator('#community h1')).toHaveText('Lobby: feed');
    await expect(page.locator('#hero .big')).toHaveText('Lobby');
    // The phone's bottom bar has Lobby on the traveller pages, never on the work panels.
    for (const path of ['/', '/plan', '/baku/transfers', '/account']) expect(await (await page.request.get(path)).text()).toMatch(/fv-tabbar[^]*?>Lobby<\/a>[^]*?My trips/);
    for (const path of ['/partner', '/admin']) expect(await (await page.request.get(path)).text()).not.toMatch(/fv-tabbar[^]*?>Lobby</);
    // Travellers' own words are never renamed.
    await signIn(page.request, `lobby-${Date.now()}@example.com`);
    await page.request.patch('/api/v1/community/me', { data: { name: 'Nora Vale', home: '', languages: '', about: '' } });
    const made = await page.request.post('/api/v1/community/posts', { headers: { 'Idempotency-Key': key() }, data: { kind: 'post', caption: 'Community garden in Sheki', place: 'Sheki' } });
    expect(made.status(), await made.text()).toBe(201);
    const id = (await made.json()).post.id;
    await page.goto(`/community#post-${id}`);
    await page.reload();
    await expect(page.locator(`#post-${id}`)).toContainText('Community garden in Sheki');
  });

  test('Trip sharing on the page: the form shows who goes that way, and its screens are real', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/community#sharing');
    const s = page.locator('#sharing');
    await expect(s.locator('h1')).toBeVisible();
    await s.getByLabel('To', { exact: true }).selectOption('shahdag');
    await s.getByLabel('Day', { exact: true }).fill('2027-02-06');
    await s.getByLabel('Day', { exact: true }).dispatchEvent('change');
    await expect(s.locator('[data-lshlook]')).toContainText('share this road that day');
    // The design's sample screens for Shahdag are gone; their links lead to Trip sharing.
    await expect(page.locator('section#match-shahdag, section#group-shahdag')).toHaveCount(0);
    await expect(page.locator('a[href="#match-shahdag"]')).toHaveCount(0);
    // Turning it on asks to sign in first.
    await s.getByRole('button', { name: /turn sharing on/ }).click();
    await expect(page.locator('#c-sign')).toBeVisible();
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
