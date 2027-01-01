import { SOCIAL } from '@/lib/brand';
import { answers, extraFor } from '@/lib/chista-trip';
import { TOWNS, type TownId } from '@/lib/towns';
import { townOf } from './chista';
import { IC } from './icons';
import { initials, type Profile } from './people';
import { PLACES, STORY_HOURS, type Attach, type Card, type Photo } from './posts';
import { esc as e } from './text';
import { inCity } from '@/lib/destinations';

/*
 * The community screens made on the server from real data, in the approved design's own markup (ADR 0041): the same
 * classes, the same addresses (#community, #post-<id>, #story-<handle>, #profile-<handle>, #me), so the design's
 * styles and its small scripts keep working. Every word a traveller wrote goes through e() first.
 * The signed-in traveller's own screens use the design's slot "anna" where its script expects it (#story-anna, data-ring).
 */

export type Viewer = { id: string; profile: Profile | null } | null;

export const I = (n: string, c = '') => `<svg class="fv-icon ${c}" viewBox="0 0 24 24" aria-hidden="true">${IC[n] ?? ''}</svg>`;
export const CAV = '<span class="fv-avatar fv-avatar--sm fv-avatar--chista" aria-hidden="true">C</span>';
const first = (p: Profile) => p.name.split(' ')[0] ?? p.name;
const mine = (v: Viewer, p: Profile) => Boolean(v && v.id === p.userId);
export const purl = (v: Viewer, p: Profile) => (mine(v, p) ? '#me' : `#profile-${p.handle}`);
const slot = (v: Viewer, p: Profile) => (mine(v, p) ? 'anna' : p.handle);
/** A small label beside a sample person's name (investor preview): never mistaken for a real traveller. */
const SAMPLE = '<span style="display:inline-block;margin-left:6px;padding:1px 7px;border-radius:999px;background:var(--surface-sunken,#EEF1F6);color:var(--text-muted,#5B6678);font-size:11px;font-weight:600;line-height:16px;vertical-align:1px">Sample</span>';

export function av(p: Profile, size = '') {
  const ok = p.idCheckedAt ? `<span class="fv-avatar__ok" title="Identity checked">${I('check')}</span>` : '';
  return `<span class="fv-avatar ${size}" data-c="${p.colour}" aria-hidden="true">${e(initials(p.name))}${ok}</span>`;
}

export function who(v: Viewer, p: Profile, sub?: string, link = true, size = '') {
  const s = sub ?? e(p.home);
  const open = link ? `<a class="who" href="${purl(v, p)}">` : '<span class="who">';
  const chk = p.idCheckedAt ? '<span class="vh">, identity checked</span>' : '';
  return `${open}${av(p, size)}<span><b>${e(p.name)}${chk}${p.sample ? SAMPLE : ''}</b><small>${s}</small></span>${link ? '</a>' : '</span>'}`;
}

export const dots = (kind: string, name: string, person = '') =>
  `<button class="dots" type="button" data-more data-kind="${e(kind)}" data-name="${e(name)}" data-person="${e(person)}" aria-label="More about ${e(name)}">${I('more')}</button>`;
export const h1 = (id: string, t: string, cls = '') => `<h1 class="title ${cls}" id="h-${id}" tabindex="-1">${t}</h1>`;
export const back = (href: string, t: string) => `<a class="back" href="${href}">${I('back', 'fv-icon--sm')}${e(t)}</a>`;
export const sec = (id: string, title: string, body: string, cls = '') =>
  `<section class="v ${cls}" id="${e(id)}" data-title="${e(title)}" data-area="community" aria-labelledby="h-${e(id)}"><div class="wrap pg">\n${body}\n</div></section>\n`;
const azn = (n: number) => `${Math.round(n).toLocaleString('en-US')} AZN`;

function photoUrl(ph: Photo, small: boolean) {
  if (ph.src) return `${ph.src}${small ? '-s' : ''}.webp`;
  return `/api/v1/community/photos/${ph.id}${small ? '?size=small' : ''}`;
}
function img(ph: Photo, big = false, lazy = true) {
  return `<img src="${e(photoUrl(ph, !big))}" alt="${e(ph.alt)}" width="4" height="3"${lazy ? ' loading=lazy' : ''}>`;
}

export function ago(d: Date, now = new Date()): string {
  const s = Math.max(0, (now.getTime() - d.getTime()) / 1000);
  if (s < 90) return 'Just now';
  if (s < 3600) return `${Math.round(s / 60)} minutes ago`;
  if (s < 86400) {
    const h = Math.round(s / 3600);
    return h === 1 ? 'An hour ago' : `${h} hours ago`;
  }
  const days = Math.floor(s / 86400);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  if (days < 14) return 'Last week';
  return inCity(null, d, { day: 'numeric', month: 'short', year: 'numeric' });
}
const shortAgo = (d: Date, now = new Date()) => {
  const h = Math.max(1, Math.round((now.getTime() - d.getTime()) / 3600_000));
  return h >= 24 ? '1 d' : `${h} h`;
};

const townName = (part: string) => TOWNS[part.replace(/\d+/g, '').replace(/ma$/, '') as keyof typeof TOWNS]?.name;
function way(route: string, tag = 'ol') {
  const ts = route.split('-').map(townName).filter(Boolean);
  return `<${tag} class="way" aria-label="The road">${ts.map((t) => `<li>${e(t!)}</li>`).join('')}</${tag}>`;
}

/** "Make this trip mine": the planner with the same towns and nights, starting a month from today, never the author's dates. */
export function planUrl(a: { route: string; people: number }, now = new Date()) {
  const d = new Date(now.getTime() + 30 * 86_400_000).toISOString().slice(0, 10);
  const people = Math.min(Math.max(a.people, 1), 7);
  return `/plan#plan--${d}--${people}a0k--${a.route.replace(/[^a-z0-9-]/g, '')}`;
}

function cta(c: Card, main = false) {
  const b = main ? 'fv-btn fv-btn--primary' : 'fv-btn fv-btn--secondary fv-btn--sm';
  const a = c.post.attach as Attach | null;
  if (a?.kind === 'plan') {
    const per = a.perPerson ? `, about <span class="num">${azn(a.perPerson)}</span> a person` : '';
    const see = a.story ? `<a class="fv-link" href="#trip-${e(a.story)}">See the trip<span class="vh">: ${e(a.title)}</span></a>` : '';
    return (
      `<div class="plan"><div>${way(a.route)}<b>Trip plan: ${e(a.title)}</b><small>${a.days} days${per}.${a.story ? ' Every car, hotel and ticket is in it.' : ''}</small></div>` +
      `<div class="pb"><a class="${b}" href="${e(planUrl(a))}">Make this trip mine</a>${see}</div></div>`
    );
  }
  const town = townOf(c);
  if ((!a || a.kind === 'chista') && town)
    return (
      `<div class="plan chi"><div>${CAV}<span><b>Want to go to ${e(TOWNS[town].name)} too?</b><small>Chista builds this trip for you in a minute: the car, a place to sleep and the tickets.</small></span></div>` +
      `<div class="pb"><a class="${b}" href="#chista-${e(c.post.id)}">Plan this with Chista</a></div></div>`
    );
  if (a?.kind === 'share')
    return `<div class="plan"><div><ol class="way" aria-label="The road"><li>Baku</li><li>${e(a.to)}</li></ol><b>Sat 6 Feb. 3 travellers so far, sharing is on</b><small>About <span class="num">43 AZN</span> each in one van, in place of 118 AZN alone.</small></div><div class="pb"><a class="${b}" href="#sharing">I am going too</a></div></div>`;
  if (a?.kind === 'ticket')
    return `<div class="plan"><div><b>${e(a.name)}</b><small>Tickets from <span class="num">${azn(a.from)}</span>, at the seller’s own price.</small></div><div class="pb"><a class="${b}" href="/baku/tickets">See tickets</a></div></div>`;
  return '';
}

function media(c: Card, big = false) {
  const p = c.post;
  if (!c.photos.length) {
    const a = p.attach as Attach | null;
    if (a?.kind === 'share')
      return `<a class="sharecard" href="#match-shahdag"><span class="fv-badge fv-badge--gold">Trip sharing</span><ol class="way" aria-label="The road"><li>Baku</li><li>${e(a.to)}</li></ol><span class="meta"><span><time datetime="2027-02-06">Sat 6 Feb</time></span><span>2 people</span><span>3 h 10 min by car</span></span></a>`;
    return '';
  }
  const n = c.photos.length;
  const where = p.place || 'a trip';
  return (
    `<div class="pm"><ul tabindex="0" aria-label="${n} photo${n > 1 ? 's' : ''} from ${e(where)}. Swipe or use the arrow keys.">${c.photos.map((ph, i) => `<li>${img(ph, true, !(big && i === 0))}</li>`).join('')}</ul>` +
    (p.booked ? `<span class="glass tl">${I('check', 'fv-icon--sm')}Booked with Ride2Room</span>` : '') +
    (n > 1 ? `<span class="glass tr num" aria-hidden="true">1 of ${n}</span>` : '') +
    '</div>'
  );
}

/** The like count the design's script adds one to when the viewer has liked it (it keeps "liked" in the browser). */
const baseLikes = (c: Card) => c.likes - (c.likedByMe ? 1 : 0);

function pacts(c: Card) {
  const i = e(c.post.id);
  return (
    `<div class="pa"><button type="button" data-like="${i}" data-n="${baseLikes(c)}" aria-pressed="${c.likedByMe}" aria-label="${c.likedByMe ? 'Liked' : 'Like'}">${I('heart')}<span class="num" data-count>${c.likes}</span></button>` +
    `<a href="#post-${i}" aria-label="Comments, ${c.comments}">${I('chat')}<span class="num" data-cmn="${i}">${c.comments}</span></a>` +
    `<button type="button" data-share="${i}" aria-label="Share this post">${I('msg')}</button>` +
    `<button type="button" class="svb" data-psave="${i}" aria-pressed="${c.savedByMe}" aria-label="${c.savedByMe ? 'Saved' : 'Save'}">${I('save')}</button></div>`
  );
}

function status(v: Viewer, c: Card) {
  if (!mine(v, c.author)) return '';
  if (!c.post.shownAt)
    return `<p class="fv-note" data-held="${e(c.post.id)}">Only you see this until you have left the place. <button class="fv-link" type="button" data-shownow="${e(c.post.id)}">I have left, show it now</button></p>`;
  if (c.post.hiddenAt) return '<p class="fv-note">Hidden while our team looks at a report. You still see it.</p>';
  if (c.post.audience !== 'everyone') return `<p class="fv-note">${c.post.audience === 'me' ? 'Only you see this.' : 'Only people who follow you see this.'}</p>`;
  return '';
}

const placeAgo = (c: Card, now: Date) => (c.post.place ? `${e(c.post.place)}, ` : '') + e(ago(c.post.shownAt ?? c.post.createdAt, now).toLowerCase());

export function feedPost(v: Viewer, c: Card, now = new Date()) {
  const i = e(c.post.id);
  const name = e(c.author.name);
  return (
    `<article class="post" id="f-${i}" data-by="${e(slot(v, c.author))}" aria-label="Post by ${name}">` +
    `<div class="phd">${who(v, c.author, placeAgo(c, now), true, 'fv-avatar--sm')}${dots('post', 'this post', mine(v, c.author) ? '' : c.author.handle)}</div>` +
    `${media(c)}${pacts(c)}<p class="cap"><b>${name}</b> <span data-cap>${e(c.post.caption)}</span></p>${status(v, c)}${cta(c)}` +
    (c.comments ? `<a class="allc" href="#post-${i}">See all <span data-cmn="${i}">${c.comments}</span> comments</a>` : `<a class="allc" href="#post-${i}">Write the first comment</a>`) +
    '</article>'
  );
}

export type CommentRow = { id: string; text: string; createdAt: Date; hidden: boolean; author: Profile; canDelete: boolean };

export function postSection(v: Viewer, c: Card, comments: CommentRow[], now = new Date()) {
  const p = c.post;
  const i = e(p.id);
  const own = mine(v, c.author);
  const cms = comments
    .map(
      (m) =>
        `<li data-cm="${e(m.id)}"><span>${av(m.author, 'fv-avatar--sm')}</span><div><p><a href="${purl(v, m.author)}"><b>${e(m.author.name)}</b></a> ${e(m.text)}</p><small>${e(ago(m.createdAt, now))}${m.hidden ? '. Hidden while our team looks at a report' : ''}</small></div>` +
        (m.canDelete ? `<button class="dots" type="button" data-cmdel="${e(m.id)}" aria-label="Delete this comment">${I('x')}</button>` : dots('comment', 'this comment', m.author.handle).replace('data-more', `data-more data-id="${e(m.id)}"`)) +
        '</li>',
    )
    .join('');
  const follow = own ? '' : `<button class="fv-btn fv-btn--outline fv-btn--sm" type="button" data-follow="${e(c.author.handle)}" aria-pressed="false">Follow</button>`;
  const del = own ? `<button class="fv-btn fv-btn--ghost fv-btn--sm" type="button" data-postdel="${i}">Delete</button>` : '';
  const more = own ? '' : dots('post', 'this post', c.author.handle).replace('data-more', `data-more data-id="${i}"`);
  const canWrite = p.kind === 'post';
  return sec(
    `post-${p.id}`,
    `Post by ${c.author.name}`,
    `${back('#community', 'Feed')}
<div class="col pone"><article class="post" data-by="${e(slot(v, c.author))}">
<div class="phd">${who(v, c.author, placeAgo(c, now))}<span style="display:flex;gap:4px">${follow}${del}${more}</span></div>
${media(c, true)}${pacts(c)}
${h1(`post-${p.id}`, `<b>${e(c.author.name)}</b> <span data-cap>${e(p.caption)}</span>`, 'cap1')}
${status(v, c)}${cta(c, true)}${askChista(c, now)}
<h2 class="h2" style="margin-top:28px">Comments</h2>
<ul class="cms" data-cms="${i}">${cms}</ul><p class="none" data-nocm${comments.length ? ' hidden' : ''}>No comments yet.</p>
${
  canWrite
    ? `<form class="cmf" data-cmf="${i}" novalidate><label class="vh" for="cm-${i}">Your comment</label><input class="fv-input" id="cm-${i}" name="comment" maxlength="300" autocomplete="off" placeholder="Add a comment"><button class="fv-btn fv-btn--outline fv-btn--sm" type="submit">Post</button></form>
<p class="fv-note">Everyone who can see the post can read comments. Phone numbers, emails and links are removed.</p>`
    : ''
}
</article></div>`,
  );
}

/** One person's 24-hour story: all their story photos of the last day, oldest first. */
export function storySection(v: Viewer, author: Profile, stories: Card[], next: string, now = new Date()) {
  const s = slot(v, author);
  const slides = stories.flatMap((c) => c.photos.map((ph) => ({ ph, c })));
  const own = mine(v, author);
  const newest = stories[stories.length - 1]!;
  const a = newest.post.attach as Attach | null;
  let btn = '';
  if (a?.kind === 'plan') btn = `<a class="svc" href="${e(planUrl(a))}">${I('route', 'fv-icon--sm')}Make this trip mine</a>`;
  if (a?.kind === 'chista') btn = `<a class="svc" href="#chista-${e(newest.post.id)}">${CAV}Plan this with Chista</a>`;
  const sl = slides
    .map(
      ({ ph, c }, i) =>
        `<figure data-sl="${i}"${i === 0 ? '' : ' hidden'}>${img(ph, true, false)}<figcaption>${c.post.place ? `<span class="glass">${I('pin', 'fv-icon--sm')}${e(c.post.place)}</span>` : ''}${c.post.caption ? `<p>${e(c.post.caption)}</p>` : ''}</figcaption></figure>`,
    )
    .join('');
  const foot = own
    ? `<p class="svown">Gone 24 hours after it first showed. <button type="button" class="fv-link" data-delstory="${e(newest.post.id)}">Delete now</button></p>`
    : `<form class="svr" data-svr="${e(author.handle)}" novalidate><label class="vh" for="svr-${e(author.handle)}">Reply to ${e(first(author))}</label><input id="svr-${e(author.handle)}" name="reply" maxlength="200" autocomplete="off" placeholder="Reply to ${e(first(author))}"><button type="submit" aria-label="Send reply">${I('msg')}</button></form>` +
      `<button class="svl" type="button" data-like="${e(newest.post.id)}" data-n="${baseLikes(newest)}" aria-pressed="${newest.likedByMe}" aria-label="Like this story">${I('heart')}<span class="vh" data-count>${newest.likes}</span></button>`;
  return `<section class="v sv" id="story-${e(s)}" data-title="${e(author.name)}, story" data-area="community" data-next="${e(next)}" data-n="${slides.length}" aria-labelledby="h-story-${e(s)}"><div class="svw">
<div class="svbars" aria-hidden="true">${'<i><b></b></i>'.repeat(slides.length)}</div>
<div class="svh"><a class="who" href="${purl(v, author)}">${av(author, 'fv-avatar--sm')}<span><b>${e(author.name)}${author.sample ? SAMPLE : ''}</b><small>${e(shortAgo(newest.post.shownAt ?? newest.post.createdAt, now))}${own ? '' : ' ago'}</small></span></a>
<h1 class="vh" id="h-story-${e(s)}" tabindex="-1">Story by ${e(author.name)}</h1>
<button type="button" data-svpause aria-pressed="false" aria-label="Pause">${I('pause')}</button>${own ? '' : dots('story', 'this story', author.handle).replace('data-more', `data-more data-id="${e(newest.post.id)}"`)}<a href="#community" aria-label="Close the story">${I('x')}</a></div>
<div class="svs">${sl}</div>
<button class="svp" type="button" data-svgo="-1" aria-label="Previous photo"></button><button class="svn" type="button" data-svgo="1" aria-label="Next photo"></button>
<div class="svf">${btn}<div class="svrow">${foot}</div></div>
</div></section>
`;
}

function cnav(cur: string, unread = 0) {
  const items: [string, string][] = [
    ['community', 'Feed'],
    ['discover', 'Discover'],
    ['sharing', 'Trip sharing'],
  ];
  return (
    `<div class="cbar"><nav class="cnav" aria-label="${SOCIAL}">${items.map(([k, t]) => `<a href="#${k}"${k === cur ? ' aria-current=page' : ''}>${t}</a>`).join('')}</nav>` +
    `<a class="fv-btn fv-btn--icon" href="#new-post" aria-label="New post or story">${I('plus')}</a>` +
    `<a class="fv-btn fv-btn--icon" href="#messages" aria-label="Messages" data-msgbtn>${I('msg')}${unread ? `<span class="n" data-msgn>${unread}</span>` : ''}</a></div>`
  );
}

export type FeedData = {
  posts: Card[];
  rings: { author: Profile; newest: Date }[];
  suggest: Profile[];
  ownStory: boolean;
};

export function feedSection(v: Viewer, d: FeedData, now = new Date()) {
  const me = v?.profile;
  const own = `<li><a href="${d.ownStory ? '#story-anna' : '#new-post'}" data-ring="anna" class="own${d.ownStory ? ' has' : ''}">${me ? av(me) : `<span class="fv-avatar" data-c="1" aria-hidden="true">${I('user')}</span>`}<i aria-hidden="true">${I('plus')}</i><span>Your story</span></a></li>`;
  const ring = d.rings
    .filter((r) => !v || r.author.userId !== v.id)
    .map((r) => `<li><a href="#story-${e(r.author.handle)}" data-ring="${e(r.author.handle)}">${av(r.author)}<span>${e(first(r.author))}</span><span class="vh">, story from ${e(shortAgo(r.newest, now))} ago</span></a></li>`)
    .join('');
  const first3 = d.posts.slice(0, 3).map((c) => feedPost(v, c, now)).join('');
  const rest = d.posts.slice(3).map((c) => feedPost(v, c, now)).join('');
  const chista = `<div class="chista feedc">${CAV}<div><p><b>Saw a place you like?</b> Tell me where, and I put the car, a place to sleep and the tickets into one plan for you. Nothing is booked without your yes.</p><p style="margin-top:8px"><a class="fv-link" href="/plan">Open the trip planner</a></p></div></div>`;
  const sug = d.suggest
    .map((p) => `<li>${who(v, p, e(p.about.slice(0, 40) || p.home))}<button class="fv-btn fv-btn--outline fv-btn--sm" type="button" data-follow="${e(p.handle)}" aria-pressed="false">Follow</button></li>`)
    .join('');
  const sampleNote = d.posts.some((c) => c.author.sample)
    ? '<p class="fv-note" style="margin:0 0 12px">People and posts marked “Sample” are examples, so the community is not empty while it opens. Everything else is written by real travellers.</p>'
    : '';
  const empty = d.posts.length ? '' : '<div class="fv-empty" style="padding-inline:0"><b class="h3">Nothing here yet</b><p>Be the first to share a place you loved.</p><a class="fv-btn fv-btn--primary fv-btn--sm" href="#new-post">New post</a></div>';
  return sec(
    'community',
    SOCIAL,
    `${h1('community', SOCIAL)}
${cnav('community')}
<div class="feed2"><div class="fmain">
<ul class="ring" aria-label="Stories, gone after 24 hours">${own}${ring}</ul>
${sampleNote}${first3}${d.posts.length > 3 ? chista : ''}${rest}${empty}
${d.posts.length ? '<p class="end">You are up to date. <a class="fv-link" href="#discover">Discover more places</a></p>' : ''}
</div>
<aside class="fside" aria-label="For you">
<h2 class="h3">Going your way</h2>
<ul class="mini"><li><a href="#match-shahdag"><b>Baku to Shahdag, Sat 6 Feb</b><small>Mariam K. and Jonas V. Sharing is on. Sample.</small></a></li></ul>
<p><a class="fv-link" href="#sharing">Turn sharing on for a trip</a></p>
${sug ? `<h2 class="h3" style="margin-top:32px">Travellers to follow</h2><ul class="sug">${sug}</ul>` : ''}
<p style="margin-top:12px"><a class="fv-link" href="#following">People you follow</a></p>
</aside></div>`,
  );
}

export function discoverSection(posts: Card[], places: string[]) {
  const grid = posts
    .flatMap((c) => c.photos.map((ph) => ({ c, ph })))
    .slice(0, 60)
    .map(({ c, ph }) => `<li data-pl="${e(c.post.place)}"><a href="#post-${e(c.post.id)}">${img(ph)}<span class="vh">Post by ${e(c.author.name)}${c.post.place ? ` from ${e(c.post.place)}` : ''}</span></a></li>`)
    .join('');
  return sec(
    'discover',
    'Discover',
    `${h1('discover', SOCIAL)}
${cnav('discover')}
<form class="srch" id="srch" role="search" method="get" action="/api/v1/community/posts" novalidate><div class="fv-control"><label class="fv-label" for="dq">A place, a traveller or a kind of trip</label><input class="fv-input" id="dq" name="q" type="search" autocomplete="off"></div></form>
<div class="chips" role="group" aria-label="Places">${['All', ...places].map((x) => `<button class="fv-chip" type="button" data-pl="${e(x)}" aria-pressed="${x === 'All'}">${e(x)}</button>`).join('')}</div>
<ul class="pgrid" id="dgrid">${grid}</ul>
<div class="fv-empty" id="dnone"${grid ? ' hidden' : ''} style="padding-inline:0"><b class="h3">No photos from there yet</b><p>Be the first to share one, or see who goes that way with trip sharing.</p><a class="fv-btn fv-btn--outline fv-btn--sm" href="#sharing">Trip sharing</a></div>
<h2 class="h2">Trips with the whole plan</h2><p class="sub">Each one opens in the trip planner as your own.</p>
<p style="margin-top:8px"><a class="fv-link" href="#trips">All trips</a></p>`,
  );
}

export type ProfileData = { person: Profile; posts: Card[]; followers: number; following: number; hasStory: boolean };

export function profileSection(v: Viewer, d: ProfileData) {
  const p = d.person;
  const own = mine(v, p);
  const k = own ? 'me' : `profile-${p.handle}`;
  const badges =
    (p.idCheckedAt ? `<span class="fv-badge fv-badge--success">${I('check')}Identity checked</span>` : own ? `<a class="fv-btn fv-btn--outline fv-btn--sm" href="#verify">${I('id', 'fv-icon--sm')}Check your identity</a>` : '') +
    (p.sample ? '<span class="fv-badge">Sample person</span>' : '');
  const btns = own
    ? `<a class="fv-btn fv-btn--primary fv-btn--sm" href="#new-post">${I('plus', 'fv-icon--sm')}New post</a><a class="fv-btn fv-btn--outline fv-btn--sm" href="#edit-profile">Change</a><a class="fv-btn fv-btn--outline fv-btn--sm" href="#who-sees">Who sees what</a>`
    : `<button class="fv-btn fv-btn--primary fv-btn--sm" type="button" data-follow="${e(p.handle)}" aria-pressed="false">Follow</button>` +
      `<a class="fv-btn fv-btn--outline fv-btn--sm" href="#chat-${e(p.handle)}" data-msgto="${e(p.handle)}">Message</a>` +
      dots('profile', p.name, p.handle).replace('class="dots"', 'class="fv-btn fv-btn--outline fv-btn--icon fv-btn--sm"').replace('data-more', `data-more data-id="${e(p.handle)}"`);
  const hl = d.hasStory && !own ? `<li><a href="#story-${e(p.handle)}" data-ring="${e(p.handle)}">${av(p)}<span>Today</span></a></li>` : '';
  const grid = d.posts
    .filter((c) => c.post.kind === 'post')
    .map(
      (c) =>
        `<li data-grid="${e(c.post.id)}"><a href="#post-${e(c.post.id)}">${c.photos[0] ? img(c.photos[0]) : `<span class="tx">${e(c.post.caption.slice(0, 60))}…</span>`}<span class="vh">Post${c.post.place ? ` from ${e(c.post.place)}` : ''}</span></a></li>`,
    )
    .join('');
  const n = d.posts.filter((c) => c.post.kind === 'post').length;
  const fn = e(first(p));
  return sec(
    k,
    own ? 'Your public profile' : p.name,
    `${back('#community', SOCIAL)}<div class="col"><div class="pf2"><div class="top">${av(p, 'fv-avatar--xl')}
<dl class="nums"><div><dd><b data-npost="${own ? 'me' : e(p.handle)}">${n}</b></dd><dt>Posts</dt></div><div><dd><b data-fol="${own ? 'anna' : e(p.handle)}">${d.followers}</b></dd><dt>Followers</dt></div><div><dd><b>${d.following}</b></dd><dt>Following</dt></div></dl></div>
${h1(k, e(p.name))}<p class="sub" style="margin-top:2px">${e(p.home || 'A traveller')}${p.languages ? `. Speaks ${e(p.languages)}` : ''}.</p>
${p.about ? `<p style="margin-top:8px">${e(p.about)}</p>` : ''}<div class="badges">${badges}</div><div class="btns">${btns}</div></div>
${own ? '<p class="fv-note" style="margin-top:12px">This is what other people see. Your family name, email, bookings and dates are never on it.</p>' : ''}
${hl ? `<ul class="ring hls" aria-label="Stories">${hl}</ul>` : ''}
</div>
<div class="ptabs" role="tablist" aria-label="${fn}’s pages"><button type="button" role="tab" aria-selected="true" aria-controls="${k}-p" id="t-${k}-p">Posts</button><button type="button" role="tab" aria-selected="false" aria-controls="${k}-s" id="t-${k}-s">Trips</button></div>
<div id="${k}-p" role="tabpanel" aria-labelledby="t-${k}-p">${grid ? `<ul class="pgrid">${grid}</ul>` : '<p class="none">No posts yet.</p>'}</div>
<div id="${k}-s" role="tabpanel" aria-labelledby="t-${k}-s" hidden>${own ? '<div class="fv-empty" style="padding-inline:0"><b class="h3">No trips yet</b><p>After a trip, share a post with your trip plan attached. Others can make the same trip with one tap.</p><a class="fv-btn fv-btn--outline fv-btn--sm" href="#new-post">New post</a></div>' : '<p class="none">No trips yet.</p>'}</div>`,
  );
}

/** #me for someone without a profile yet: how to join. */
export function joinSection(signedIn: boolean, anonymous: boolean) {
  const body = !signedIn || anonymous
    ? `<p class="lead">Sign in with your email to post, follow travellers and write to them. Reading is open to everyone.</p><div class="act one" style="margin-top:16px"><a class="fv-btn fv-btn--primary" href="/account#f14" data-signin>Sign in</a></div>`
    : `<p class="lead">Your public profile is made when you first post, follow or write. Others see your first name and one letter of your family name, never your email, bookings or dates.</p>
<form class="form" id="join-form" novalidate><div class="fv-control"><label class="fv-label" for="jn-name">Your first name</label><input class="fv-input" id="jn-name" name="name" maxlength="40" autocomplete="given-name"></div><div class="act one"><button class="fv-btn fv-btn--primary" type="submit">Make my profile</button></div></form>`;
  return sec('me', 'Your public profile', `${back('#community', SOCIAL)}<div class="col">${h1('me', 'Your public profile')}${body}</div>`);
}

export function editSection(p: Profile) {
  return sec(
    'edit-profile',
    'Change your public profile',
    `${back('#me', 'Your public profile')}
<div class="col">${h1('edit-profile', 'Change your public profile')}
<form class="form" id="pf-form" novalidate>
<div class="fv-control"><label class="fv-label" for="pf-name">Name shown</label><input class="fv-input" id="pf-name" name="name" value="${e(p.name)}" maxlength="80" autocomplete="off"></div>
<p class="hint">Always your first name and one letter of the family name, made from what you type.</p>
<div class="fv-control"><label class="fv-label" for="pf-home">Where you live</label><input class="fv-input" id="pf-home" name="home" value="${e(p.home)}" maxlength="60" autocomplete="off"></div>
<p class="hint">A country or a city. Leave it empty to show nothing.</p>
<div class="fv-control"><label class="fv-label" for="pf-lang">Languages you speak</label><input class="fv-input" id="pf-lang" name="languages" value="${e(p.languages)}" maxlength="80" autocomplete="off"></div>
<div class="fv-control"><label class="fv-label" for="pf-about">A few words about how you travel</label><textarea class="fv-input" id="pf-about" name="about" maxlength="300" rows="3">${e(p.about)}</textarea></div>
<p class="hint">Phone numbers, emails and links are removed.</p>
<div class="act one"><button class="fv-btn fv-btn--primary" type="submit">Save</button></div></form></div>`,
  );
}

export function newPostSection(trips: { id: string; title: string }[]) {
  const opt = (l: string[]) => l.map((x) => `<option>${e(x)}</option>`).join('');
  return sec(
    'new-post',
    'New post',
    `${back('#community', 'Feed')}
<div class="col">${h1('new-post', 'New post')}
<form class="form" id="np-form" novalidate>
<div class="seg" role="radiogroup" aria-label="Kind"><label><input type="radio" name="kind" value="post" checked><span>Post</span></label><label><input type="radio" name="kind" value="story"><span>Story, 24 hours</span></label></div>
<div class="up"><label class="fv-btn fv-btn--outline fv-btn--sm">${I('camera', 'fv-icon--sm')}<span>Add photos</span><input class="vh" type="file" accept="image/jpeg,image/png,image/webp,image/avif" multiple id="np-photos" aria-label="Add photos"></label><div class="thumbs" id="np-thumbs"></div></div>
<p class="hint">Up to 6 photos. Place and phone details inside the photo are removed before anyone sees it.</p>
<div class="fv-control" data-postonly><label class="fv-label" for="np-cap">What was it like?</label><textarea class="fv-input" id="np-cap" name="caption" maxlength="600" rows="3"></textarea></div>
<div class="fv-control"><label class="fv-label" for="np-place">Place</label><select class="fv-input" id="np-place" name="place">${opt(PLACES)}</select></div>
<p class="hint">The town or the sight, never the exact spot. A story can wait until you have left the place.</p>
<div class="fv-control"><label class="fv-label" for="np-plan">Attach a trip plan</label><select class="fv-input" id="np-plan" name="plan">${trips.map((t) => `<option value="${e(t.id)}">${e(t.title)}</option>`).join('')}<option value="" selected>No plan</option></select></div>
<p class="hint">People who like your post can make the same trip with one tap. Your dates, prices paid and hotel room stay private.${trips.length ? '' : ' Plans you make in the <a class="fv-link" href="/plan">trip planner</a> show up here.'}</p>
<div class="fv-control"><label class="fv-label" for="np-aud">Who sees it</label><select class="fv-input" id="np-aud" name="audience"><option value="everyone">Everyone</option><option value="followers">People who follow you</option><option value="me">Only you</option></select></div>
<div class="rows" style="margin-top:4px"><div><label for="np-late"><b>Show it after I have left</b><small>For posts and stories made while you travel</small></label><input class="fv-switch" type="checkbox" id="np-late" name="late"></div></div>
<p class="fv-help" id="np-err" role="alert" hidden></p>
<div class="act one"><button class="fv-btn fv-btn--primary" type="submit">Share</button></div>
</form></div>`,
  );
}

export function followingSection(v: Viewer, people: Profile[]) {
  // The design's script shows #fol-list or #fol-none and each <li data-by> by what the traveller follows.
  const list = people.map((p) => `<li data-by="${e(p.handle)}">${who(v, p)}<button class="fv-btn fv-btn--outline fv-btn--sm" type="button" data-follow="${e(p.handle)}" aria-pressed="true">Following</button></li>`).join('');
  return sec(
    'following',
    'Following',
    `${back('#community', 'Feed')}
${h1('following', 'People you follow')}
<p class="lead">Their new posts and stories come first in your feed.</p>
<div class="fv-empty" id="fol-none" style="padding-inline:0;margin-top:12px"${list ? ' hidden' : ''}><b class="h3">You follow nobody yet</b><p>Follow a traveller whose trips you like. Their next story shows up first.</p></div>
<ul class="sug" id="fol-list" style="margin-top:16px"${list ? '' : ' hidden'}>${list}</ul>`,
  );
}

/** The part of the page's JSON-LD that lists posts (agents read it; same public posts as the page). */
export function postsLd(posts: Card[], site: string) {
  return {
    '@type': 'ItemList',
    name: 'Posts',
    itemListElement: posts
      .filter((c) => c.post.kind === 'post' && c.post.audience === 'everyone' && c.post.shownAt)
      .slice(0, 30)
      .map((c) => ({
        '@type': 'SocialMediaPosting',
        headline: c.post.caption.slice(0, 100),
        author: { '@type': 'Person', name: c.author.name },
        ...(c.post.place ? { contentLocation: c.post.place } : {}),
        datePublished: (c.post.shownAt ?? c.post.createdAt).toISOString(),
        url: `${site}/community/post/${c.post.id}`,
        interactionStatistic: [{ '@type': 'InteractionCounter', interactionType: 'https://schema.org/LikeAction', userInteractionCount: c.likes }],
      })),
  };
}

/* ---------- messages and activity (part 2) ---------- */

export type ChatData = {
  person: Profile;
  threadId: string | null;
  state: 'open' | 'request' | 'sent' | 'new';
  messages: { id: string; authorId: string; text: string; postId: string | null; createdAt: Date }[];
  shared: Map<string, Card | null>;
  followsMe: boolean;
  iFollow: boolean;
};

function bubble(v: Viewer, d: ChatData, m: ChatData['messages'][number]) {
  const own = Boolean(v && m.authorId === v.id);
  const post = m.postId ? d.shared.get(m.postId) : null;
  const card = post
    ? `<a class="shared" href="#post-${e(post.post.id)}">${post.photos[0] ? img(post.photos[0]) : ''}<span><b>${e(post.author.name)}</b><small>${e(post.post.caption.slice(0, 70))}${post.post.caption.length > 70 ? '…' : ''}</small></span></a>`
    : '';
  const text = m.text ? (own ? `<div class="fv-msg fv-msg--user" data-m="${e(m.id)}"><div class="fv-msg__body">${e(m.text)}</div></div>` : `<div class="fv-msg" data-m="${e(m.id)}">${av(d.person, 'fv-avatar--sm')}<div class="fv-msg__body">${e(m.text)}</div></div>`) : '';
  return text + (card ? card.replace('<a class="shared"', `<a class="shared" data-m="${e(m.id)}"`) : '');
}

export function chatSection(v: Viewer, d: ChatData) {
  const p = d.person;
  const nm = first(p);
  const rel = d.followsMe && d.iFollow ? 'You follow each other' : d.followsMe ? 'Follows you' : d.iFollow ? 'You follow them. They do not follow you' : 'Does not follow you';
  const sub = d.state === 'new' ? (d.followsMe ? 'You have not written to each other' : 'You have not written to each other. Does not follow you') : rel + (p.home ? `. ${e(p.home)}` : '');
  const strict = d.state === 'sent' || (d.state === 'new' && !d.followsMe);
  const head = `<div class="chh">${who(v, p, sub)}${dots('profile', `${p.name}`, p.handle).replace('data-more', `data-more data-id="${e(p.handle)}"`)}</div>`;
  const msgs = d.messages.map((m) => bubble(v, d, m)).join('');
  const rq =
    d.state === 'request'
      ? `<div class="rqbox" data-lrq="${e(d.threadId!)}"><p><b>${e(nm)} wants to send you messages.</b> You have not followed each other. Until you accept, phone numbers, emails and links are removed and ${e(nm)} cannot see if you are here.</p><div class="btns"><button class="fv-btn fv-btn--primary" type="button" data-lyes="${e(d.threadId!)}">Accept</button><button class="fv-btn fv-btn--ghost" type="button" data-lno="${e(d.threadId!)}">Delete</button><button class="fv-btn fv-btn--ghost" type="button" data-more data-direct="report" data-kind="profile" data-id="${e(p.handle)}" data-name="${e(p.name)}" data-person="${e(p.handle)}">Report</button></div></div>`
      : '';
  const note =
    d.state === 'new' && !d.followsMe
      ? `<p class="sub" style="padding:20px 0">Your first message goes to ${e(nm)} as a request. Until ${e(nm)} accepts, phone numbers, emails and links are removed.</p>`
      : d.state === 'sent'
        ? `<p class="sub" style="padding:12px 0">Sent as a request. Until ${e(nm)} accepts, phone numbers, emails and links are removed, and you can send up to 3 messages.</p>`
        : '';
  const form = `<form class="cmf" data-dmf="${e(p.handle)}" data-lthread="${e(d.threadId ?? '')}" data-lto="${e(p.handle)}"${strict ? ' data-strict' : ''}${d.state === 'request' ? ' hidden' : ''} novalidate><label class="vh" for="dm-in-${e(p.handle)}">Message to ${e(nm)}</label><input class="fv-input" id="dm-in-${e(p.handle)}" name="message" maxlength="500" autocomplete="off" placeholder="Message"><button class="fv-btn fv-btn--outline fv-btn--sm" type="submit">Send</button></form>`;
  const foot = d.state === 'open' ? '<p class="fv-note">Nothing you write here is an order to Chista, and nobody can ask you to pay outside Ride2Room.</p>' : '<p class="fv-note">Never pay or share documents in messages. Ride2Room does not ask for that here.</p>';
  return sec(
    `chat-${p.handle}`,
    `Messages with ${p.name}`,
    `${back('#messages', 'Messages')}<div class="col">${head}<h1 class="vh" id="h-chat-${e(p.handle)}" tabindex="-1">Messages with ${e(p.name)}</h1><div class="chat" id="dm-${e(p.handle)}" data-lthread="${e(d.threadId ?? '')}" aria-live="polite">${msgs}</div>${rq}${note}${form}${foot}</div>`,
  );
}

export type ThreadRow = { person: Profile; state: 'open' | 'request' | 'sent'; last: { text: string; mine: boolean; post: boolean } | null; unread: number };

export function messagesSection(v: Viewer, rows: ThreadRow[]) {
  const li = (r: ThreadRow) => {
    const last = r.last ? (r.last.text ? `${r.last.mine ? 'You: ' : ''}${e(r.last.text.slice(0, 60))}${r.last.text.length > 60 ? '…' : ''}` : r.last.mine ? 'You shared a post' : 'Shared a post') : '';
    const sub = r.state === 'sent' ? `Request sent. ${last}` : last;
    return `<li><a href="#chat-${e(r.person.handle)}">${av(r.person)}<span><b>${e(r.person.name)}${r.person.sample ? SAMPLE : ''}</b><small>${sub}</small></span>${r.unread || r.state === 'request' ? '<i class="dot" aria-label="New"></i>' : ''}</a></li>`;
  };
  const inbox = rows.filter((r) => r.state !== 'request');
  const reqs = rows.filter((r) => r.state === 'request');
  const chista = `<li><a href="/account#chat">${CAV.replace('fv-avatar--sm ', '')}<span><b>Chista</b><small>Your guide. Ask anything about a trip.</small></span></a></li>`;
  const body = !v?.profile
    ? `<p class="lead">Sign in and make your profile to write to travellers.</p><div class="act one" style="margin-top:16px"><a class="fv-btn fv-btn--primary" href="/account#f14" data-signin>Sign in</a></div>`
    : `<div class="ptabs" role="tablist" aria-label="Messages"><button type="button" role="tab" aria-selected="true" aria-controls="ms-in" id="t-ms-in">Messages</button><button type="button" role="tab" aria-selected="false" aria-controls="ms-rq" id="t-ms-rq">Requests${reqs.length ? ` (${reqs.length})` : ''}</button></div>
<div id="ms-in" role="tabpanel" aria-labelledby="t-ms-in"><ul class="thr">${chista}${inbox.map(li).join('')}</ul>${inbox.length ? '' : '<p class="none">No messages yet. Open a traveller’s profile and tap Message.</p>'}</div>
<div id="ms-rq" role="tabpanel" aria-labelledby="t-ms-rq" hidden><p class="sub" style="padding:14px 0 4px">From people you do not follow. They do not know you have seen it until you accept.</p>${reqs.length ? `<ul class="thr">${reqs.map(li).join('')}</ul>` : '<p class="none">No requests.</p>'}</div>`;
  return sec('messages', 'Messages', `${back('#community', 'Feed')}<div class="col">${h1('messages', 'Messages')}${body}</div>`);
}

export type ActivityRow = { kind: 'like' | 'comment' | 'follow' | 'request'; who: Profile; postId?: string; text?: string; at: Date; isNew: boolean };

export function activitySection(v: Viewer, items: ActivityRow[], now = new Date()) {
  const li = (i: ActivityRow) => {
    const n = e(i.who.name);
    const [href, t] =
      i.kind === 'like'
        ? [`#post-${e(i.postId!)}`, `${n} liked your post`]
        : i.kind === 'comment'
          ? [`#post-${e(i.postId!)}`, `${n} wrote: “${e((i.text ?? '').slice(0, 80))}”`]
          : i.kind === 'follow'
            ? [purl(v, i.who), `${n} started following you`]
            : [`#chat-${e(i.who.handle)}`, `${n} wants to send you a message`];
    return `<li${i.isNew ? ' data-new' : ''}><a href="${href}">${av(i.who)}<span><b>${t}</b><small>${e(ago(i.at, now))}</small></span>${i.isNew ? '<i class=dot aria-label=New></i>' : ''}</a></li>`;
  };
  const body = !v?.profile
    ? '<p class="lead">Sign in to see who liked and answered your posts.</p>'
    : items.length
      ? `<ul class="thr act2">${items.map(li).join('')}</ul>`
      : '<p class="none">Nothing yet. Likes, comments, new followers and message requests come here.</p>';
  return sec('activity', 'Activity', `${back('#community', 'Feed')}<div class="col">${h1('activity', 'Activity')}${body}</div>`);
}

/* ---------- Chista from a post (part 3) ---------- */

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/** "Ask Chista about <town>": short answers worked out from the planner's roads and prices. */
function askChista(c: Card, now: Date) {
  const town = townOf(c);
  if (!town) return '';
  const i = e(c.post.id);
  const qa = answers(town, isoDay(new Date(now.getTime() + 14 * 864e5)));
  return (
    `<div class="askc" id="chista-ask-${i}"><div class="hd">${CAV}<b>Ask Chista about ${e(TOWNS[town].name)}</b></div>` +
    `<div class="quick" role="group" aria-label="Questions for Chista">${qa.map(([q], n) => `<button class=fv-chip type=button data-qa=${n} aria-expanded=false>${e(q)}</button>`).join('')}</div>` +
    qa.map(([, a], n) => `<p class="ans" data-ans="${n}" hidden>${e(a)}</p>`).join('') +
    '</div>'
  );
}

/** The design's "Your trip to <town>" screen for one post: three questions, then Chista's draft from the API. */
export function chistaSection(c: Card, town: TownId, now = new Date()) {
  const i = e(c.post.id);
  const name = e(TOWNS[town].name);
  const x = extraFor(town);
  const min = isoDay(new Date(now.getTime() + 864e5));
  const val = isoDay(new Date(now.getTime() + 14 * 864e5));
  const like = `, like ${e(c.author.name.split(' ')[0] ?? '')}`;
  const chips =
    '<button class="fv-chip" type="button" data-lchmod="cheaper" aria-pressed="false">Make it cheaper</button>' +
    (x ? `<button class="fv-chip" type="button" data-lchmod="extra" aria-pressed="false">Add ${e(x.name)}</button>` : '') +
    (town === 'baku' ? '' : '<button class="fv-chip" type="button" data-lchmod="share" aria-pressed="false">Share the car</button>');
  return sec(
    `chista-${c.post.id}`,
    `Plan ${TOWNS[town].name} with Chista`,
    `${back(`#post-${c.post.id}`, 'The post')}
<div class="col chv" data-lchista="${i}"><h1 class="title " id="h-chista-${i}" tabindex="-1">Your trip to ${name}</h1>
<div class="fv-msg">${CAV}<div class="fv-msg__body">${e(c.author.name)} went to ${name}. I can build the same trip for you and take it all the way to booking. Three things first.</div></div>
<form class="form" id="chf-${i}" data-lchf="${i}" action="/api/v1/community/posts/${i}/plan" method="get" novalidate>
<div class="fv-control"><label class="fv-label" for="ch-day-${i}">Which day do you leave Baku?</label><input class="fv-input" id="ch-day-${i}" name="day" type="date" min="${min}" value="${val}"></div>
<div class="fv-control"><label class="fv-label" for="ch-n-${i}">Who is going?</label><select class="fv-input" id="ch-n-${i}" name="people"><option value="1a0k">1 adult</option><option value="2a0k" selected>2 adults</option><option value="3a0k">3 adults</option><option value="2a2k">2 adults, 2 children</option></select></div>
<div class="fv-control"><label class="fv-label" for="ch-d-${i}">How long?</label><select class="fv-input" id="ch-d-${i}" name="nights"><option value="1" selected>2 days, 1 night${like}</option><option value="2">3 days, 2 nights</option><option value="3">4 days, 3 nights</option></select></div>
<div class="next2" data-chgo><button class="fv-btn fv-btn--primary" type="submit">Build my trip</button></div>
</form>
<div class="chout" id="cho-${i}" hidden aria-live="polite">
<div class="fv-msg">${CAV}<div class="fv-msg__body" data-chsay></div></div>
<div class="draft"><ol class="way" aria-label="The road" data-chway></ol><ul class="rows2" data-chrows></ul>
<p class="tot"><span>All together, an estimate</span><b class="num" data-chtot></b></p><p class="sub" data-chper></p></div>
<div class="quick" role="group" aria-label="Change the plan">${chips}</div>
<div class="next2"><a class="fv-btn fv-btn--primary" href="/plan" data-chopen>Open this plan</a>${town === 'baku' ? '' : '<a class="fv-btn fv-btn--ghost" href="#sharing" data-chshare>Find people to share the car</a>'}</div>
<ol class="how"><li><b>You look at the plan and change what you like</b><span>Nothing is booked and nothing is paid yet.</span></li><li><b>I ask our drivers and hotels</b><span>First I need the number and the size of your bags. Then offers come back and I show you the best.</span></li><li><b>You say yes, then you pay</b><span>I never book or pay without your yes on the screen.</span></li></ol>
</div></div>`,
  );
}
