import { checkDeadline, groupBooking, groupOffers, seatsOf } from './sharing-book';
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { Db } from '../db';
import { communityComment, communityFollow, communityPost, communityProfile, trip, user } from '../db/schema';
import { blockedBetween, counts, following, iBlocked, profileOf, type Profile } from './people';
import { listPosts, type Card } from './posts';
import { activity, messagesOf, threads, type ThreadView } from './messages';
import * as R from './render';
import { townOf } from './chista';
import * as RS from './render-sharing';
import { SOCIAL } from '@/lib/brand';
import { asksForMe, groupOf, mySharing } from './sharing';

/*
 * The /community page (ADR 0041): the approved design, with its sample feed, posts, stories and profiles taken out and
 * the real ones put in their place, made on the server for whoever asks (signed in or not), so people and AI agents
 * read the same content without running any script. Screens not built yet (messages, trip sharing) stay as designed,
 * with their samples.
 */

/** Screens this page makes from data; the design's sample copies of them are removed. */
const MADE = [/^community$/, /^post-/, /^story-/, /^discover$/, /^profile-/, /^me$/, /^edit-profile$/, /^new-post$/, /^following$/, /^messages$/, /^chat-/, /^activity$/, /^chista-/, /^sharing$/, /^verify$/, /^match-shahdag$/, /^ask-shahdag$/, /^group-shahdag$/];
/** Design screens that are only for the design review. */
const DROP = [/^admin-/, /^pages$/];

export function cutSections(html: string, drop: (id: string) => boolean): { html: string; at: number } {
  let out = '';
  let i = 0;
  let at = -1;
  const re = /<section class="v[^"]*" id="([^"]+)"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    if (!drop(m[1]!)) continue;
    const end = html.indexOf('</section>', m.index);
    if (end === -1) break;
    out += html.slice(i, m.index);
    if (at === -1) at = out.length;
    i = end + '</section>'.length;
    while (html[i] === '\n') i++;
    re.lastIndex = i;
  }
  out += html.slice(i);
  return { html: out, at };
}

const safeJson = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, '');

export type PageViewer = { id: string; anonymous: boolean } | null;

export async function communityPage(db: Db, design: string, who: PageViewer, site: string, now = new Date()): Promise<string> {
  const profile = who && !who.anonymous ? await profileOf(db, who.id) : null;
  const viewer: R.Viewer = who ? { id: who.id, profile } : null;
  const me = who ? { id: who.id } : null;

  const feed = await listPosts(db, me, { kind: 'post', limit: 40 }, now);
  const stories = await listPosts(db, me, { kind: 'story', limit: 120 }, now);
  const follows = await following(db, who?.id ?? null);
  const blocked = await blockedBetween(db, who?.id ?? null);

  // Stories by person, oldest first inside each; people in order of their newest story (the ones you follow first).
  const byAuthor = new Map<string, Card[]>();
  for (const c of [...stories.items].reverse()) {
    if (!c.photos.length) continue;
    const l = byAuthor.get(c.author.userId) ?? [];
    l.push(c);
    byAuthor.set(c.author.userId, l);
  }
  const rings = [...byAuthor.values()]
    .map((l) => ({ author: l[0]!.author, newest: l[l.length - 1]!.post.shownAt ?? l[l.length - 1]!.post.createdAt, cards: l }))
    .filter((r) => r.cards.some((c) => c.post.shownAt))
    .sort((a, b) => Number(follows.has(b.author.userId)) - Number(follows.has(a.author.userId)) || b.newest.getTime() - a.newest.getTime());
  const ownStory = Boolean(who && byAuthor.has(who.id));

  // People: authors on the page, the ones you follow, and a few to suggest.
  const people = new Map<string, Profile>();
  for (const c of [...feed.items, ...stories.items]) people.set(c.author.userId, c.author);
  const followRows = follows.size
    ? await db
        .select({ p: communityProfile })
        .from(communityProfile)
        .innerJoin(user, eq(user.id, communityProfile.userId))
        .where(and(inArray(communityProfile.userId, [...follows]), isNull(user.deletedAt)))
    : [];
  for (const r of followRows) people.set(r.p.userId, r.p);
  // The sample people too: the screens not built yet (messages, trip sharing) link to their profiles.
  const samples = await db.select().from(communityProfile).where(eq(communityProfile.sample, true)).limit(20);
  for (const p of samples) if (!people.has(p.userId)) people.set(p.userId, p);
  // The people you write with.
  const convs: ThreadView[] = profile ? await threads(db, profile) : [];
  for (const t of convs) if (!people.has(t.with.userId)) people.set(t.with.userId, t.with);
  if (profile) people.set(profile.userId, profile);
  for (const id of blocked) people.delete(id);
  const suggest = [...people.values()].filter((p) => p.userId !== who?.id && !follows.has(p.userId)).slice(0, 3);

  // Every person's own posts for their profile (up to 30 each).
  const profilePosts = new Map<string, Card[]>();
  const extra = new Map<string, Card>();
  for (const p of people.values()) {
    const l = await listPosts(db, me, { authorId: p.userId, limit: 30 }, now);
    profilePosts.set(p.userId, l.items);
    for (const c of l.items) extra.set(c.post.id, c);
  }
  for (const c of feed.items) extra.set(c.post.id, c);
  const allPosts = [...extra.values()].filter((c) => c.post.kind === 'post');
  const n = await counts(db, [...people.keys()]);

  // Comments for every post on the page.
  const ids = allPosts.map((c) => c.post.id);
  const cmRows = ids.length
    ? await db
        .select({ c: communityComment, a: communityProfile })
        .from(communityComment)
        .innerJoin(communityProfile, eq(communityProfile.userId, communityComment.authorId))
        .innerJoin(user, eq(user.id, communityComment.authorId))
        .where(and(inArray(communityComment.postId, ids), isNull(communityComment.deletedAt), isNull(user.deletedAt)))
        .orderBy(communityComment.createdAt)
    : [];
  const cms = new Map<string, R.CommentRow[]>();
  for (const r of cmRows) {
    if (blocked.has(r.c.authorId)) continue;
    if (r.c.hiddenAt && r.c.authorId !== who?.id) continue;
    const post = extra.get(r.c.postId)!;
    const l = cms.get(r.c.postId) ?? [];
    l.push({ id: r.c.id, text: r.c.text, createdAt: r.c.createdAt, hidden: Boolean(r.c.hiddenAt), author: r.a, canDelete: Boolean(who && (r.c.authorId === who.id || post.post.authorId === who.id)) });
    cms.set(r.c.postId, l);
  }

  const myTrips = profile ? await db.select().from(trip).where(eq(trip.customerId, profile.userId)).orderBy(desc(trip.createdAt)).limit(10) : [];

  let out: string[] = [];
  out.push(R.feedSection(viewer, { posts: feed.items, rings: rings.map((r) => ({ author: r.author, newest: r.newest })), suggest, ownStory }, now));
  for (const c of allPosts) {
    out.push(R.postSection(viewer, c, cms.get(c.post.id) ?? [], now));
    const town = townOf(c);
    if (town) out.push(R.chistaSection(c, town, now));
  }
  const ringOrder = rings.filter((r) => r.author.userId !== who?.id);
  rings.forEach((r) => {
    const own = r.author.userId === who?.id;
    const at = ringOrder.indexOf(r);
    const next = own || at === -1 ? '' : ringOrder[at + 1]?.author.handle ?? '';
    out.push(R.storySection(viewer, r.author, r.cards, next, now));
  });
  if (who && !ownStory && byAuthor.has(who.id)) out.push(R.storySection(viewer, profile!, byAuthor.get(who.id)!, '', now));
  const places = [...new Set(feed.items.map((c) => c.post.place.split(',').pop()!.trim()).filter(Boolean))].slice(0, 8);
  out.push(R.discoverSection(feed.items, places));
  for (const p of people.values()) {
    const c = n.get(p.userId)!;
    out.push(R.profileSection(viewer, { person: p, posts: profilePosts.get(p.userId) ?? [], followers: c.followers, following: c.following, hasStory: byAuthor.has(p.userId) }));
  }
  if (!profile) out.push(R.joinSection(Boolean(who), Boolean(who?.anonymous)));
  if (profile) out.push(R.editSection(profile));
  out.push(R.newPostSection(myTrips.map((t) => ({ id: t.id, title: `Trip ${t.ref}, ${t.adults + t.children} ${t.adults + t.children > 1 ? 'people' : 'person'}` }))));
  out.push(R.followingSection(viewer, [...people.values()].filter((p) => follows.has(p.userId))));

  // Messages and activity (part 2): the list, one conversation per person on the page, and Activity.
  out.push(
    R.messagesSection(
      viewer,
      convs.map((t) => ({ person: t.with, state: t.state, last: t.last ? { text: t.last.text, mine: t.last.authorId === who!.id, post: Boolean(t.last.postId) } : null, unread: t.unread })),
    ),
  );
  let unread = 0;
  if (profile) {
    const followers = new Set(
      (await db.select({ id: communityFollow.followerId }).from(communityFollow).where(eq(communityFollow.followeeId, profile.userId))).map((r) => r.id),
    );
    const byPerson = new Map(convs.map((t) => [t.with.userId, t]));
    for (const p of people.values()) {
      if (p.userId === profile.userId) continue;
      const t = byPerson.get(p.userId);
      const m = t ? await messagesOf(db, profile, t.thread.id, null, now, false) : null;
      out.push(
        R.chatSection(viewer, {
          person: p,
          threadId: t?.thread.id ?? null,
          state: t?.state ?? 'new',
          messages: m?.messages ?? [],
          shared: m?.shared ?? new Map(),
          followsMe: followers.has(p.userId),
          iFollow: follows.has(p.userId),
        }),
      );
    }
    unread = convs.filter((t) => t.unread || t.state === 'request').length;
  }
  out.push(R.activitySection(viewer, profile ? await activity(db, profile, now) : [], now));

  // Trip sharing (part 4): the form and your sharing, one match and ask screen per sharing, your groups, the identity check.
  const mine = profile ? await mySharing(db, profile, now) : [];
  const tomorrow = new Date(now.getTime() + 4 * 3600_000 + 864e5).toISOString().slice(0, 10);
  out.push(RS.sharingSection(viewer, { signedIn: Boolean(profile), mine, asks: profile ? await asksForMe(db, profile, now) : [], tomorrow, unread }));
  out.push(RS.verifySection(Boolean(profile?.adultConfirmedAt || profile?.idCheckedAt)));
  if (profile) {
    const groups = new Set<string>();
    for (const x of mine) {
      out.push(RS.matchSection(viewer, profile, x));
      for (const m of x.matches) out.push(RS.askSection(profile, x, m));
      if (x.groupId) groups.add(x.groupId);
    }
    for (const gid of groups) {
      await checkDeadline(db, gid, now).catch(() => null);
      const g = await groupOf(db, profile, gid);
      const offers = g.group.status === 'asking' ? await groupOffers(db, profile, gid, now) : [];
      const parts = await seatsOf(db, gid);
      const b = await groupBooking(db, gid);
      out.push(
        RS.groupSection(viewer, {
          id: gid,
          fromPlace: g.group.fromPlace,
          toPlace: g.group.toPlace,
          day: g.group.day,
          members: g.members,
          mineUser: profile.userId,
          people: g.people,
          car: g.car,
          leave: g.leave.from,
          est: g.est,
          messages: g.messages,
          names: g.names,
          status: g.group.status,
          offers: offers.map((o) => ({ id: o.offer.id, company: o.provider.name, sample: o.provider.sample, car: o.offer.carModel, year: o.offer.carYear, totalMinor: o.offer.totalMinor, yourPartMinor: o.yourPartMinor })),
          parts: parts.map((s) => ({ mine: s.userId === profile.userId, userId: s.userId, seats: s.seats, amountMinor: s.amountMinor, status: s.status })),
          payBy: g.group.payBy,
          askedAt: g.group.askedAt,
          bookingRef: b?.ref ?? null,
        }),
      );
    }
  }

  const cut = cutSections(design, (id) => MADE.some((r) => r.test(id)) || DROP.some((r) => r.test(id)));
  // The social part's name, set in one place (lib/brand.ts), in the design's own words only: never in what travellers wrote.
  const named = (x: string) => x.replace(/\bCommunity\b/g, SOCIAL);
  let html = named(cut.html.slice(0, cut.at)) + out.join('') + named(cut.html.slice(cut.at));
  out = [];

  // The design's sample screens (trip sharing) link to "new message" screens: one conversation screen per person now.
  html = html.replace(/href="#chat-new-([a-z0-9]+)"/g, 'href="#chat-$1"');
  // Its sample sharing screens for Shahdag are real screens now: their links go to Trip sharing.
  html = html.replace(/href="#(?:match|ask|group)-shahdag"/g, 'href="#sharing"');
  // The messages button shows unread conversations and requests (the design's own badge is its sample).
  html = html.replace(/<span class="n" data-msgn>\d+<\/span>/g, '');
  if (unread) html = html.replace(/(data-msgbtn>)(<svg[^]*?<\/svg>)/g, `$1$2<span class="n" data-lmsgn>${unread}</span>`);
  // The design's footer link to its review screens, and its "Design preview" strip.
  html = html.replace(/<li><a href="#admin-reported">Admin preview<\/a><\/li>/g, '').replace(/<p class="preview">.*?<\/p>\n?/, '');
  // The header's avatar is the signed-in traveller's own, or "Sign in".
  html = html.replace(
    /<a class="meb pub" href="#me" aria-label="Your public profile">.*?<\/a>/,
    profile
      ? `<a class="meb pub" href="#me" aria-label="Your public profile">${R.av(profile, 'fv-avatar--sm')}</a>`
      : who && !who.anonymous
        ? '<a class="meb pub" href="#me" aria-label="Your public profile"><span class="fv-avatar fv-avatar--sm" data-c="1" aria-hidden="true">+</span></a>'
        : '<a class="fv-btn fv-btn--outline fv-btn--sm pub" href="/account#sign-in">Sign in</a>',
  );

  // The same header as every other page (Home, Baku, the planner): logo, "What do you need?", the five menu items, then
  // the bell, the traveller's avatar or "Sign in", and the phone menu, so nothing moves between pages.
  html = html.replace(/<header class="bar fv-topbar" id="bar">([^]*?)<\/header>/, (_m, inner: string) => {
    const logo = /<a class="home"[^]*?<\/a>/.exec(inner)?.[0] ?? '';
    const bell = /<a [^>]*id="bell"[^]*?<\/a>/.exec(inner)?.[0].replace(' pub"', '"') ?? '';
    const me = (/<a class="meb pub"[^]*?<\/a>|<a class="fv-btn fv-btn--outline fv-btn--sm pub" href="\/account#sign-in">Sign in<\/a>/.exec(inner)?.[0] ?? '')
      .replace('class="meb pub"', 'class="meb"')
      .replace('class="fv-btn fv-btn--outline fv-btn--sm pub"', 'class="fv-btn fv-btn--ghost fv-btn--sm wide"');
    const menu = /<button class="fv-btn fv-btn--icon narrow pub"[^]*?<\/button>/.exec(inner)?.[0].replace(' pub"', '"') ?? '';
    return (
      `<header class="bar fv-topbar" id="bar">\n ${logo}\n` +
      ` <a class="find" href="/"><svg class="fv-icon fv-icon--sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M10.5 4 A6.5 6.5 0 1 1 10.5 17 A6.5 6.5 0 1 1 10.5 4 Z"/><path class="b" d="M15.3 15.3 L20 20"/></svg><span>What do you need?</span></a>\n` +
      ` <nav aria-label="Main"><a href="/#places">Destinations</a><a href="/plan">Trip planner</a><a href="#community" data-nav aria-current="page">${SOCIAL}</a><a href="/account#trips">My trips</a><a href="/account#partners">Partner with us</a></nav>\n` +
      ` <div class="fv-topbar__end">${bell}${me}${menu}</div>\n</header>`
    );
  });
  // The header's layout as on the other pages (their bundle's rules; this page's own stylesheet drew it differently).
  html = html.replace(
    '</head>',
    '<style>.bar{padding:0 20px}.bar .find,.bar .wide{display:none}.bar a.home{margin-right:0}.bar nav+.fv-topbar__end{display:flex;align-items:center;justify-content:flex-end;gap:0;margin:0 -10px 0 auto}' +
      '@media(min-width:1024px){.bar{gap:16px;height:60px;padding:0 44px}.bar a.home{margin-right:0}.bar nav{display:flex;align-items:center;gap:0;margin:0 0 0 auto}' +
      '.bar nav a{padding:0 16px!important}.bar .wide{display:inline-flex}.bar nav+.fv-topbar__end{margin:0 -14px 0 12px;min-width:164px}}</style></head>',
  );

  // The design's scripts read names and follower counts from window.R2R.people, keyed by the screen slot.
  const peopleData: Record<string, { n: string; fol: number }> = {};
  for (const p of people.values()) {
    const c = n.get(p.userId)!;
    const k = p.userId === who?.id ? 'anna' : p.handle;
    peopleData[k] = { n: p.name, fol: c.followers - (follows.has(p.userId) ? 1 : 0) };
  }
  if (!peopleData.anna) peopleData.anna = { n: profile?.name ?? 'You', fol: 0 };
  html = html.replace(/window\.R2R=(\{.*?\});?<\/script>/s, (m, json: string) => {
    let data: Record<string, unknown>;
    try {
      data = JSON.parse(json);
    } catch {
      return m;
    }
    // Sample names still used by the screens that are not built yet (messages, trip sharing) keep working.
    const old = (data.people ?? {}) as Record<string, { n: string; fol: number }>;
    data.people = { ...Object.fromEntries(Object.entries(old).filter(([k]) => k !== 'anna')), ...peopleData };
    return `window.R2R=${safeJson(data)};</script>`;
  });

  // What the traveller has done, as the design's scripts keep it in the browser, taken from the server on every load.
  const state = {
    v1: { follow: Object.fromEntries([...people.values()].filter((p) => follows.has(p.userId)).map((p) => [p.handle, 1])), blocked: [] as string[] },
    v2: {
      like: Object.fromEntries([...extra.values(), ...stories.items].filter((c) => c.likedByMe).map((c) => [c.post.id, 1])),
      save: Object.fromEntries([...extra.values()].filter((c) => c.savedByMe).map((c) => [c.post.id, 1])),
      story: ownStory,
    },
    signedIn: Boolean(who && !who.anonymous),
    member: Boolean(profile),
    handle: profile?.handle ?? null,
    blockedHandles: who ? (await handles(db, await iBlocked(db, who.id))) : [],
  };
  const head = `<script>window.R2R_LIVE=${safeJson(state)};(function(s){try{var a=JSON.parse(localStorage.getItem('r2r-social-v1')||'{}'),b=JSON.parse(localStorage.getItem('r2r-social-v2')||'{}');a.follow=s.v1.follow;a.blocked=[];b.like=s.v2.like;b.save=s.v2.save;b.story=s.v2.story;b.cm={};b.posted=null;b.dm={sofia:'no'};b.sent={};localStorage.setItem('r2r-social-v1',JSON.stringify(a));localStorage.setItem('r2r-social-v2',JSON.stringify(b))}catch(e){}})(window.R2R_LIVE)</script>`;
  const at = html.indexOf('</head>');
  html = html.slice(0, at) + head + html.slice(at);

  // Structured data: the design's own, with the real posts in place of its sample list.
  html = html.replace(/<script type="application\/ld\+json">(.*?)<\/script>/s, (m, json: string) => {
    try {
      const ld = JSON.parse(json) as { '@graph'?: { '@type': string; name?: string }[] };
      const g = (ld['@graph'] ?? []).filter((x) => !(x['@type'] === 'ItemList' && x.name === 'Posts'));
      g.push(R.postsLd(feed.items, site) as never);
      ld['@graph'] = g;
      return `<script type="application/ld+json">${safeJson(ld)}</script>`;
    } catch {
      return m;
    }
  });
  return html;
}

async function handles(db: Db, ids: string[]) {
  if (!ids.length) return [];
  const rows = await db.select({ h: communityProfile.handle }).from(communityProfile).where(inArray(communityProfile.userId, ids));
  return rows.map((r) => r.h);
}

/** A stable address for one post (/community/post/<id>): the page opens it, agents get the same server-made HTML. */
export async function postExists(db: Db, id: string) {
  const [p] = await db
    .select({ id: communityPost.id })
    .from(communityPost)
    .where(and(eq(communityPost.id, id), isNull(communityPost.deletedAt), isNull(communityPost.hiddenAt), eq(communityPost.audience, 'everyone'), sql`${communityPost.shownAt} <= now()`));
  return Boolean(p);
}
