import { SOCIAL } from '@/lib/brand';
import { AREAS, clockOf, FROM, TO, type Intent, type Match } from './sharing';
import type { Profile } from './people';
import { av, back, CAV, dots, h1, I, sec, who, type Viewer } from './render';
import { esc as e } from './text';
import { cityMoment } from '@/lib/destinations';

/*
 * Trip sharing screens from real data, in the approved design's markup (ADR 0041 part 4): #sharing, #verify,
 * #match-<sharing>, #ask-<sharing>--<target>, #group-<group>. Buttons use their own data-l* names so the design's
 * preview script leaves them alone; /live/community.js sends them to the API.
 */

const DAY = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const time = (d: string) => `<time datetime="${e(d)}">${e(DAY(d))}</time>`;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const road = (i: { fromPlace: string; toPlace: string }) => `${FROM[i.fromPlace] ?? i.fromPlace} to ${TO[i.toPlace] ?? i.toPlace}`;
const mins = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`);
const carName = (c: string | null) => (c === 'van' ? 'Van' : 'Sedan');

export function bagsText(b: { small: number; medium: number; large: number }) {
  const parts = [b.large && `${b.large} large`, b.medium && `${b.medium} medium`, b.small && `${b.small} small`].filter(Boolean);
  return parts.length ? `Bags: ${parts.join(', ')}` : 'No bags';
}

function counter(id: string, label: string, hint: string, name: string, value: number, min: number, max: number, less: string, more: string) {
  return (
    `<div class="cnt"><span><b id="${id}">${e(label)}</b><small>${e(hint)}</small></span><span class="fv-counter" role="group" aria-labelledby="${id}">` +
    `<button type="button" data-lstep="-1" aria-label="${e(less)}">${I('minus')}</button><output data-lk="${name}">${value}</output>` +
    `<button type="button" data-lstep="1" aria-label="${e(more)}">${I('plus')}</button></span>` +
    `<input type="hidden" name="${name}" value="${value}" data-min="${min}" data-max="${max}"></div>`
  );
}

export type MySharing = { intent: Intent; matches: Match[]; asked: { id: string; targetId: string }[]; groupId: string | null };
export type AskForMe = { ask: { id: string; message: string }; intent: Intent; profile: Profile; until: Date };

export function sharingSection(v: Viewer, d: { signedIn: boolean; mine: MySharing[]; asks: AskForMe[]; tomorrow: string; unread: number }) {
  const opt = (m: Record<string, string>, sel: string) => Object.entries(m).map(([k, n]) => `<option value="${k}"${k === sel ? ' selected' : ''}>${e(n)}</option>`).join('');
  const form = `<form class="form shf" id="lshf" data-lshf method="post" action="/api/v1/community/sharing" novalidate>
<div class="seg" role="radiogroup" aria-label="What to share"><label><input type="radio" name="what" value="car" checked><span>A car</span></label><label><input type="radio" name="what" value="tour" disabled><span>A tour</span></label><label><input type="radio" name="what" value="ticket" disabled><span>Tickets</span></label></div>
<p class="hint">Tours and tickets come next. For now, share a car.</p>
<div class="fv-control"><label class="fv-label" for="lsh-from">From</label><select class="fv-input" id="lsh-from" name="from">${opt(FROM, 'baku')}</select></div>
<div class="fv-control"><label class="fv-label" for="lsh-to">To</label><select class="fv-input" id="lsh-to" name="to">${opt(TO, 'shahdag')}</select></div>
<div class="fv-control"><label class="fv-label" for="lsh-day">Day</label><input class="fv-input" id="lsh-day" name="day" type="date" min="${e(d.tomorrow)}" value="${e(d.tomorrow > '2027-02-06' ? d.tomorrow : '2027-02-06')}"></div>
<div class="fv-control"><label class="fv-label" for="lsh-flex">Can your day move?</label><select class="fv-input" id="lsh-flex" name="flexible"><option value="0">That day only</option><option value="1">A day before or after</option></select></div>
${counter('l-lsh-n', 'People', 'A child needs a seat too', 'people', 1, 1, 7, 'One person less', 'One person more')}
<div><h2>Your bags</h2><p class="hint">Number and size, so we match you with a car where everything fits.</p>
${counter('l-lsh-bs', 'Small', 'Cabin bag or backpack', 'small', 0, 0, 8, 'One small bag less', 'One small bag more')}
${counter('l-lsh-bm', 'Medium', 'Up to 65 cm', 'medium', 1, 0, 8, 'One medium bag less', 'One medium bag more')}
${counter('l-lsh-bl', 'Large', 'Up to 80 cm, skis, a pushchair', 'large', 0, 0, 8, 'One large bag less', 'One large bag more')}</div>
<div class="fv-control"><label class="fv-label" for="lsh-area">Pick-up area</label><select class="fv-input" id="lsh-area" name="area">${AREAS.map((a) => `<option${a === 'City centre area' ? ' selected' : ''}>${e(a)}</option>`).join('')}</select></div>
<div class="fv-control"><label class="fv-label" for="lsh-lf">Leave from</label><input class="fv-input" id="lsh-lf" name="leaveFrom" type="time" value="08:00" step="900"></div>
<div class="fv-control"><label class="fv-label" for="lsh-lt">Leave by</label><input class="fv-input" id="lsh-lt" name="leaveTo" type="time" value="10:00" step="900"></div>
<div class="fv-control"><label class="fv-label" for="lsh-who">Share with</label><select class="fv-input" id="lsh-who" name="with"><option>All travellers of 18 or older</option><option disabled>Women only (comes with the identity company)</option></select></div>
<div class="fv-control"><label class="fv-label" for="lsh-lang">A language you share</label><select class="fv-input" id="lsh-lang" name="language"><option value="">Any language</option><option>English</option><option>Russian</option><option>Azerbaijani</option><option>German</option></select></div>
<div class="act one"><button class="fv-btn fv-btn--primary" type="submit">${d.signedIn ? 'Turn sharing on' : 'Sign in and turn sharing on'}</button></div>
<p class="hint">Others see your first name, the road, the day and how many you are. Never your address, phone or hotel. You can turn it off at any time.</p>
<p class="hint" data-lshlook aria-live="polite"></p>
</form>`;
  const li = (x: MySharing) => {
    const i = x.intent;
    const n = x.matches.reduce((a, m) => a + m.party.length, 0);
    const [state, btn] = x.groupId
      ? ['You share this trip with your group.', `<a class="fv-btn fv-btn--secondary fv-btn--sm" href="#group-${e(x.groupId)}">Open the group</a>`]
      : x.asked.length
        ? ['Your request is waiting for their yes. They have 24 hours.', `<a class="fv-btn fv-btn--outline fv-btn--sm" href="#match-${e(i.id)}">See</a>`]
        : n
          ? [`${plural(n, 'traveller')} go your way.`, `<a class="fv-btn fv-btn--secondary fv-btn--sm" href="#match-${e(i.id)}">See the match</a>`]
          : ['Sharing is on. Nobody goes your way yet. We tell you as soon as someone does. If nobody does by three days before, Chista offers a day close to yours, a group tour or your own car.', ''];
    const off = `<button class="fv-btn fv-btn--ghost fv-btn--sm" type="button" data-lshoff="${e(i.id)}">Turn off</button>`;
    return `<li data-lmys="${e(i.id)}"><span><b>${e(road(i))}</b><small>${time(i.day)}. ${plural(i.people, 'person', 'people')}. <span>${e(state)}</span></small></span><span style="display:flex;gap:6px;flex-wrap:wrap">${btn}${off}</span></li>`;
  };
  const asks = d.asks.length
    ? `<h2 class="h2">Asking to join you</h2><ul class="mys">${d.asks
        .map(
          (a) =>
            `<li><span>${who(v, a.profile, `${e(plural(a.intent.people, 'person', 'people'))}. ${e(bagsText(a.intent.bags))}. ${e(a.intent.area)}. Can leave ${clockOf(a.intent.leaveFrom)} to ${clockOf(a.intent.leaveTo)}`)}` +
            (a.ask.message ? `<small style="display:block;margin-top:6px">“${e(a.ask.message)}”</small>` : '') +
            `<small style="display:block;margin-top:6px">${e(road(a.intent))}, ${time(a.intent.day)}. Answer by ${e(a.until.toISOString().slice(11, 16))} UTC, or it counts as no.</small></span>` +
            `<span style="display:flex;gap:6px"><button class="fv-btn fv-btn--primary fv-btn--sm" type="button" data-lshyes="${e(a.ask.id)}">Yes</button><button class="fv-btn fv-btn--ghost fv-btn--sm" type="button" data-lshno="${e(a.ask.id)}">No</button></span></li>`,
        )
        .join('')}</ul>`
    : '';
  const list = d.signedIn
    ? `<h2 class="h2">Your sharing</h2><ul class="mys" id="lmys">${d.mine.map(li).join('')}</ul>${d.mine.length ? '' : '<p class="none">You have not turned sharing on for a trip yet.</p>'}`
    : '';
  return sec(
    'sharing',
    'Trip sharing',
    `${h1('sharing', SOCIAL)}
<div class="cbar"><nav class="cnav" aria-label="${SOCIAL}"><a href="#community">Feed</a><a href="#discover">Discover</a><a href="#sharing" aria-current=page>Trip sharing</a></nav><a class="fv-btn fv-btn--icon" href="#new-post" aria-label="New post or story">${I('plus')}</a></div>
<div class="two"><div>
<h2 class="h2" style="margin-top:24px">Going somewhere? Do not go alone</h2>
<p class="lead">Say where and when. When someone goes the same way on the same day, we bring you together, and everyone pays less. You do not need a booking first.</p>
${asks}${form}${list}
</div>
<aside class="side" aria-label="How trip sharing works">
<h2 class="h2">How it works</h2>
<ol class="how"><li><b>You turn sharing on for a trip</b><span>A car, a tour or tickets. Before you book anything.</span></li><li><b>We find people who go the same way</b><span>Same road and day, and a car where all people and bags fit.</span></li><li><b>You all say yes</b><span>Everyone has a checked identity. Nobody is added without a yes from all.</span></li><li><b>One request, and each pays for their own seats</b><span>Chista asks our drivers for the group. The price is divided by seats and everyone pays Ride2Room separately, never each other.</span></li></ol>
<p><a class="fv-link" href="#sharing-rules">All the rules of trip sharing</a></p><p style="margin-top:8px"><a class="fv-link" href="#safety">How we keep sharing safe</a></p>
</aside></div>`,
  );
}

function partyLi(v: Viewer, x: { intent: Intent; profile: Profile }) {
  const p = x.profile;
  return (
    `<li><div class="hd">${who(v, p, `${e(p.home)}${p.languages ? `. Speaks ${e(p.languages)}` : ''}`)}${dots('traveller', p.name, p.handle)}</div>` +
    `<p class="meta">${p.idCheckedAt ? '<span class="ok">Identity checked</span>' : p.adultConfirmedAt ? '<span>Said they are 18 or older</span>' : ''}</p>` +
    `<p class="wh"><span>${plural(x.intent.people, 'person', 'people')}</span><span>${e(bagsText(x.intent.bags))}</span><span>${e(x.intent.area)}</span><span>Can leave ${clockOf(x.intent.leaveFrom)} to ${clockOf(x.intent.leaveTo)}</span></p></li>`
  );
}

const names = (m: Match) => m.party.map((x) => x.profile.name.split(' ')[0]).join(' and ');

/** #match-<sharing>: up to three trips to join, the best first. */
export function matchSection(v: Viewer, me: Profile, x: MySharing) {
  const i = x.intent;
  const waiting = new Set(x.asked.map((a) => a.targetId));
  const body = x.matches.length
    ? x.matches
        .map((m, n) => {
          const asked = waiting.has(m.target.id);
          return (
            `${n ? '<hr style="margin:32px 0;border:0;border-top:1px solid var(--line)">' : ''}<h2 class="h2">${n ? `Or: ${e(names(m))}` : `${e(names(m))}`}</h2>` +
            `<ul class="parties">${m.party.map((p) => partyLi(v, p)).join('')}</ul>` +
            `<div class="chista" style="margin-top:12px">${CAV}<div><p>${plural(m.people, 'person', 'people')} and ${e(bagsText(m.bags).replace('Bags: ', '').replace('No bags', 'no bags'))} fit one <b>${carName(m.car)}</b>. Everyone can leave at ${clockOf(m.leave)}.</p></div></div>` +
            `<table class="cost cmp"><tbody><tr><th scope="row">You alone, ${i.people > 4 ? 'a van' : 'a sedan'}</th><td>${m.est.alone} AZN</td></tr><tr><th scope="row">Together, your part of a ${carName(m.car).toLowerCase()}</th><td>${m.est.part} AZN</td></tr></tbody><tfoot><tr><th scope="row">You keep</th><td>${m.est.keep} AZN</td></tr></tfoot></table>` +
            `<p class="fv-note" style="margin-top:10px">An estimate from today’s prices: ${m.est.car} AZN for the car, by seats. The real price comes from the drivers’ offers after you all agree.</p>` +
            `<div class="act" style="margin-top:16px"><p class="pr"><b>About ${m.est.part} AZN</b><small>You pay nothing now</small></p>` +
            (asked
              ? '<span class="fv-badge">Request sent. They have 24 hours to answer.</span>'
              : me.adultConfirmedAt || me.idCheckedAt
                ? `<a class="fv-btn fv-btn--primary" href="#ask-${e(i.id)}--${e(m.target.id)}">Ask to share</a>`
                : `<a class="fv-btn fv-btn--primary" href="#verify">Confirm your age to ask</a>`) +
            '</div>'
          );
        })
        .join('')
    : cityMoment(null, i.day).getTime() - Date.now() < 3 * 864e5
      ? `<p class="lead">Nobody goes your way yet, and the day is close. Other ways to keep it cheap:</p><ul class="acts-list"><li><a href="/baku/tours">A seat in a group tour</a><small>A fixed price for each seat, with a guide.</small></li><li><a href="/baku/transfers">A car of your own</a><small>Drivers send offers; you choose.</small></li>${i.flexible ? '' : '<li><span>Say you are flexible by a day</span><small>Turn sharing off and on again with “A day before or after is fine” ticked.</small></li>'}</ul>`
      : '<p class="lead">Nobody goes your way yet. We tell you as soon as someone does.</p>';
  const est = x.matches[0]?.est;
  return sec(
    `match-${i.id}`,
    `Sharing: ${road(i)}`,
    `${back('#sharing', 'Trip sharing')}
<div class="two"><div>
${h1(`match-${i.id}`, x.matches.length ? `${x.matches.length === 1 ? `${e(names(x.matches[0]!))} go${x.matches[0]!.party.length === 1 ? 'es' : ''} your way` : `${x.matches.length} trips go your way`}` : 'Nobody goes your way yet')}
<p class="lead">${e(road(i))}, ${time(i.day)}.${est ? ` ${mins(est.minutes)} by car, ${est.km} km.` : ''} None of you has booked yet.</p>
${body}
<h2 class="h2">Who sees what</h2>
<div class="sees"><div><h3>Before you all agree</h3><ul><li>First name, country, languages</li><li>The road, the day, people and bags</li><li>An area of the town, not an address</li></ul></div>
<div><h3>After you all agree</h3><ul><li>A chat for this group only</li><li>The pick-up order and hours</li><li>The driver’s name, car and plate</li></ul></div>
<div class="never"><h3>Never</h3><ul><li>Phone, email or family name</li><li>Your hotel or home address</li><li>Your other trips and bookings</li></ul></div></div>
</div>
<aside class="side ride-side" aria-label="Your part"><div class="split"><p class="big num">${est ? est.part : '–'} <small>AZN, your part, an estimate</small></p><p>${est ? `In place of ${est.alone} AZN alone. ` : ''}You pay nothing now, and only after you have seen the driver’s offer.</p></div></aside></div>`,
  );
}

/** #ask-<sharing>--<target>: what they will see, the pick-up area and a hello. */
export function askSection(me: Profile, x: MySharing, m: Match) {
  const i = x.intent;
  const id = `ask-${i.id}--${m.target.id}`;
  const say = [`Hello, I am going to ${TO[i.toPlace] ?? ''} that day too.`, 'I travel light and I am on time.', 'I can leave early if that helps.'];
  return sec(
    id,
    `Ask to share the trip to ${TO[i.toPlace] ?? ''}`,
    `${back(`#match-${i.id}`, 'The match')}
<div class="col">${h1(id, `Ask ${e(names(m))} to share`)}
<p class="lead">${e(road(i))}, ${time(i.day)}. About ${m.est.part} AZN for you.</p>
<form class="form" data-lshask="${e(i.id)}" data-ltarget="${e(m.target.id)}" novalidate>
<h2>What they will see</h2>
<div class="cnt" style="display:block;padding:14px 18px"><span class="who">${av(me)}<span><b>${e(me.name)}</b><small>${e(me.home)}${me.languages ? `. Speaks ${e(me.languages)}` : ''}</small></span></span><small style="margin-top:10px">${plural(i.people, 'person', 'people')}. ${e(bagsText(i.bags))}. Can leave ${clockOf(i.leaveFrom)} to ${clockOf(i.leaveTo)}.</small></div>
<div class="fv-control"><label class="fv-label" for="las-area-${e(i.id)}">Pick-up area</label><select class="fv-input" id="las-area-${e(i.id)}" name="area">${AREAS.map((a) => `<option${a === i.area ? ' selected' : ''}>${e(a)}</option>`).join('')}</select></div>
<p class="hint">They see the area only. You give the address to the driver after the car is booked.</p>
<h2>Say hello</h2><div class="quick" role="group" aria-label="Ready sentences">${say.map((s) => `<button class="fv-chip" type="button" data-lsay>${e(s)}</button>`).join('')}</div>
<div class="fv-control"><label class="fv-label" for="las-msg-${e(i.id)}">Your message</label><textarea class="fv-input" id="las-msg-${e(i.id)}" name="message" maxlength="300" rows="3"></textarea></div>
<p class="hint">Phone numbers, emails and links are removed.</p>
<div class="act"><p class="pr"><b>About ${m.est.part} AZN</b><small>Nothing is paid now</small></p><button class="fv-btn fv-btn--primary" type="submit">Send request</button></div>
</form></div>`,
  );
}

export type GroupData = {
  id: string;
  fromPlace: string;
  toPlace: string;
  day: string;
  members: { intent: Intent; profile: Profile }[];
  mineUser: string;
  people: number;
  car: string | null;
  leave: number;
  est: { part: number; car: number; alone: number } | null;
  messages: { id: string; authorId: string; text: string }[];
  names: Map<string, Profile>;
  /** Part 4b: where the group is in booking. */
  status: string;
  offers: { id: string; company: string; sample: boolean; car: string; year: number; totalMinor: number; yourPartMinor: number }[];
  parts: { mine: boolean; seats: number; amountMinor: number; status: string }[];
  payBy: Date | null;
  askedAt: Date | null;
  bookingRef: string | null;
};

const money = (minor: number) => `${Math.round(minor / 100)} AZN`;
const at = (d: Date) => new Date(d.getTime() + 4 * 3600_000).toISOString().slice(11, 16) + ', ' + DAY(new Date(d.getTime() + 4 * 3600_000).toISOString().slice(0, 10));

/** What the group does now: ask drivers, pick an offer, pay each part, or booked. */
function stage(g: GroupData) {
  const opener = g.members.find((m) => !m.profile.sample) ?? g.members[0]!;
  const iOpen = opener.intent.userId === g.mineUser;
  const first = (p: Profile) => p.name.split(' ')[0] ?? p.name;
  const box = (inner: string) => `<div class="fv-banner" style="margin-top:16px;display:block">${inner}</div>`;
  if (g.status === 'open')
    return iOpen
      ? box(`<b>Ask our drivers for the group</b><p>One request with all ${plural(g.people, 'person', 'people')} and every bag. Drivers see the pick-up areas, never an address. Nothing is paid now.</p><button class="fv-btn fv-btn--primary" type="button" data-lgask="${e(g.id)}" style="margin-top:12px">Ask drivers</button>`)
      : box(`<b>Waiting for ${e(first(opener.profile))} to ask our drivers</b><p>${e(first(opener.profile))} opened this trip first, so they ask and pick the offer.</p>`);
  if (g.status === 'asking') {
    const late = g.askedAt && Date.now() - g.askedAt.getTime() > 12 * 3600_000;
    const canPick = iOpen || late;
    const list = g.offers.length
      ? `<ul class="acts-list" style="margin-top:12px">${g.offers
          .map(
            (o) =>
              `<li><div style="display:flex;justify-content:space-between;gap:12px;align-items:center;width:100%"><span><b>${e(o.company)}</b>${o.sample ? ' <span class="fv-badge">Sample</span>' : ''}<small>${e(o.car)}, ${o.year} or newer. The car ${money(o.totalMinor)}, your part <b>${money(o.yourPartMinor)}</b></small></span>${canPick ? `<button class="fv-btn fv-btn--outline fv-btn--sm" style="flex:none;width:auto;min-width:0" type="button" data-lgpick="${e(o.id)}" data-lg="${e(g.id)}">Choose</button>` : ''}</div></li>`,
          )
          .join('')}</ul>`
      : '<p>Offers are coming. This page shows them as they arrive.</p>';
    return box(`<b>${canPick ? 'Choose the offer for the group' : `${e(first(opener.profile))} chooses the offer`}</b><p>Divided by seats. ${canPick ? (iOpen ? 'You have 12 hours from asking.' : `${e(first(opener.profile))} did not choose in 12 hours, so anyone in the group may.`) : 'Within 12 hours of asking; after that anyone in the group may.'}</p>${list}`);
  }
  if (g.status === 'picked') {
    const mine = g.parts.find((p) => p.mine);
    const paid = g.parts.filter((p) => p.status === 'held').length;
    return box(
      `<b>Each pays their own part by ${g.payBy ? at(g.payBy) : 'the deadline'}</b><p>${paid} of ${g.parts.length} paid. Your part is held on your card and taken only when everyone’s part is held. Whoever does not pay in time leaves the group; the rest then see the new price and choose again, or leave for free.</p>` +
        (mine?.status === 'due'
          ? `<button class="fv-btn fv-btn--primary" type="button" data-lgpay="${e(g.id)}" style="margin-top:12px">Pay my part, ${money(mine.amountMinor)}</button>`
          : mine?.status === 'held'
            ? `<p><b>Your part, ${money(mine.amountMinor)}, is held.</b> We wait for the others.</p>`
            : ''),
    );
  }
  if (g.status === 'booking') return box('<b>Everyone paid. Booking the car now</b><p>This takes a moment. Nobody can leave until it is done.</p>');
  if (g.status === 'booked')
    return box(`<b>Booked${g.bookingRef ? `, ${e(g.bookingRef)}` : ''}</b><p>Everyone paid their part. The driver gets each pick-up address; you get the driver’s name, car and plate the day before.</p>`);
  return '';
}

/** #group-<group>: everyone said yes. The car request, offers and each one's payment come in the next step. */
export function groupSection(v: Viewer, g: GroupData) {
  const who1 = (uid: string) => g.names.get(uid);
  const first = (p: Profile) => p.name.split(' ')[0] ?? p.name;
  const others = g.members.filter((m) => m.intent.userId !== g.mineUser).map((m) => first(m.profile));
  const opener = g.members[0]!;
  const bubbles = g.messages
    .map((m) => {
      const p = who1(m.authorId);
      const mine = m.authorId === g.mineUser;
      return `<div class="fv-msg${mine ? ' fv-msg--user' : ''}" data-m="${e(m.id)}">${!mine && p ? av(p, 'fv-avatar--sm') : ''}<div class="fv-msg__body">${e(m.text)}</div></div>`;
    })
    .join('');
  const to = TO[g.toPlace] ?? g.toPlace;
  return sec(
    `group-${g.id}`,
    `${to}, ${DAY(g.day)}: your group`,
    `${back('#sharing', 'Trip sharing')}
<div class="two"><div>
${h1(`group-${g.id}`, `To ${e(to)} together`)}
<p class="lead">${time(g.day)}, leaving ${e(FROM[g.fromPlace] ?? '')} at ${clockOf(g.leave)}. ${plural(g.people, 'person', 'people')} in one ${carName(g.car).toLowerCase()}.</p>
<ol class="steps3 gst"><li data-done><span class="no">${I('check')}</span><div><b>Everyone said yes</b><p>${e([...others, 'you'].join(', ').replace(/, ([^,]*)$/, ' and $1'))}.</p></div></li>
<li${g.status !== 'open' ? ' data-done' : ''}><span class="no">${g.status !== 'open' ? I('check') : '2'}</span><div><b>Chista asks our drivers for the group</b><p>One request for all of you. ${(() => { const o = g.members.find((m) => !m.profile.sample) ?? g.members[0]!; return o.intent.userId === g.mineUser ? 'You opened this trip first, so you pick the offer.' : `${e(first(o.profile))}, who opened this trip first, picks the offer.`; })()}</p></div></li>
<li${g.status === 'booked' ? ' data-done' : ''}><span class="no">${g.status === 'booked' ? I('check') : '3'}</span><div><b>Each confirms and pays their own part</b><p>Divided by seats. Nobody pays for another traveller.</p></div></li>
<li><span class="no">4</span><div><b>The driver gets each address</b><p>Only the driver sees them. You see the pick-up order and hours.</p></div></li></ol>
${stage(g)}
<h2 class="h2">Who goes</h2>
<table class="cost cmp"><tbody>${g.members.map((m) => `<tr><th scope="row">${m.intent.userId === g.mineUser ? 'You' : e(m.profile.name)}, ${plural(m.intent.people, 'person', 'people')}</th><td>${e(m.intent.area)}</td></tr>`).join('')}</tbody></table>
<h2 class="h2">Group chat</h2>
<div class="chat" id="lgchat-${e(g.id)}" data-lgroup="${e(g.id)}" data-lgstate="${e(`${g.status}:${g.offers.length}:${g.parts.filter((p) => p.status !== 'due').length}`)}" aria-live="polite">${bubbles || '<p class="sys">Say hello. Everyone here said yes to travelling together.</p>'}</div>
<form class="cmf" data-lgchat="${e(g.id)}" novalidate><label class="vh" for="lgc-${e(g.id)}">Message to the group</label><input class="fv-input" id="lgc-${e(g.id)}" name="message" maxlength="500" autocomplete="off" placeholder="Message to the group"><button class="fv-btn fv-btn--outline fv-btn--sm" type="submit">Send</button></form>
<p class="fv-note">Phone numbers, emails and links are removed. Nothing you write here is an order to Chista.</p>
<ul class="acts-list" style="margin-top:20px"><li><button type="button" class="dg" data-lgleave="${e(g.id)}"><span>Leave the group<small>${g.status === 'booked' ? 'The car is booked: leaving gives nothing back for now. Giving your seat to another traveller, with your money back, comes in a later step. The others never pay more.' : 'Free until the car is booked. The others then choose again at the new price.'}</small></span></button></li></ul>
</div>
<aside class="side ride-side" aria-label="Your part"><div class="split">${(() => {
    const mine = g.parts.find((p) => p.mine);
    if (mine) {
      const word = { due: 'to pay', held: 'held on your card', charged: 'paid', given_up: 'given up' }[mine.status] ?? '';
      return `<p class="big num">${Math.round(mine.amountMinor / 100)} <small>AZN, your part, ${word}</small></p><p>${plural(mine.seats, 'seat')} of the chosen offer, divided by seats. Nobody pays for another traveller.</p>`;
    }
    return `<p class="big num">${g.est ? g.est.part : '–'} <small>AZN, your part, an estimate</small></p><p>${g.est ? `Today’s estimate: ${g.est.car} AZN for the car, in place of ${g.est.alone} AZN alone. ` : ''}You pay Ride2Room for your own seats, after you have seen the driver’s offer.</p>`;
  })()}</div></aside></div>`,
  );
}

/** #verify: the stand-in before the identity company: the traveller confirms 18+ and their own name. Only the answer is kept. */
export function verifySection(checked: boolean) {
  return sec(
    'verify',
    'Confirm your age',
    `${back('#sharing', 'Trip sharing')}
<div class="col">${h1('verify', checked ? 'Your age is confirmed' : 'Confirm your age, once')}
<p class="lead">Trip sharing is for travellers of 18 or older. ${checked ? 'You have done it. Others see “Said they are 18 or older”, not “Identity checked”.' : 'You do it one time, before your first request.'}</p>
${
  checked
    ? '<div class="act one" style="margin-top:24px"><a class="fv-btn fv-btn--primary" href="#sharing">Back to trip sharing</a></div>'
    : `<form data-lverify novalidate><ol class="steps3"><li data-done><span class="no">${I('check')}</span><div><b>Your profile</b><p>First name, country and languages are filled in.</p></div></li>
<li><span class="no">2</span><div><label style="display:flex;gap:10px;align-items:flex-start"><input type="checkbox" name="adult" required> <span><b>I am 18 or older, and the name on my profile is my own</b></span></label></div></li>
<li><span class="no">3</span><div><b>Later: a real identity check</b><p>A licensed identity company will check a passport or identity card before trip sharing opens to real travellers. It is not connected yet, so nothing is asked or uploaded here.</p></div></li></ol>
<div class="fv-banner" style="margin-top:20px"><div><b>What we keep</b>Only your answer and its time. Other travellers see “Said they are 18 or older”. This is your own word, not an identity check.</div></div>
<div class="act one" style="margin-top:24px"><button class="fv-btn fv-btn--primary" type="submit">Confirm</button></div></form>`
}
</div>`,
  );
}
