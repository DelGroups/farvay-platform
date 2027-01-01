import { cityOf, DEFAULT_CITY, countryOf, type City } from '@/lib/destinations';
import type { CityContent } from './types';

/**
 * The city page, one template for every city (ADR 0053 step 5). The frame (style, header, menu, footer, the moving scene's
 * code) is the approved city design as it is (designs/baku.html, ADR 0004); each city's words, prices and pictures come
 * from its content file and are put into the same places. For the launch city the result is the approved page byte for
 * byte (tests/city-page.spec.ts), so a new design version shows up at once as a failing test rather than a silent change.
 */

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const CHEVRON = '<svg class="fv-icon " viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9.5 L12 15.5 L18 9.5"/></svg>';
const CHAT = '<svg class="fv-icon " viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5 H20 V16 H11 L6.5 20 V16 H4 Z"/><path class="b" d="M8 10.5 H16"/></svg>';
// The planned address in the design; lib/site withOwnAddress serves it with the real one.
const SITE = 'https://farvay.com';

type Page = { city: City; c: CityContent; cur: string };

/** A price in running text stays on one line: a no-break space between the number and the currency. */
const nb = (p: Page, s: string) => s.replace(new RegExp(`(\\d) ${p.cur.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'g'), `$1\u00a0${p.cur}`);
const money = (p: Page, n: number) => `<span class="az" data-azn="${n}">${n} ${p.cur}</span>`;
const min = (xs: number[]) => Math.min(...xs);

/** Cut the one place between `from` and `to` (from included, to not) out of the design and put `put` there. */
function swap(html: string, from: string, to: string, put: string): string {
  const a = html.indexOf(from);
  const b = a === -1 ? -1 : html.indexOf(to, a + from.length);
  if (a === -1 || b === -1 || html.indexOf(from, a + 1) !== -1) throw new Error(`City design changed: cannot find one place for ${from.slice(0, 40)}`);
  return html.slice(0, a) + put + html.slice(b);
}

function once(html: string, find: string, put: string): string {
  const a = html.indexOf(find);
  if (a === -1 || html.indexOf(find, a + 1) !== -1) throw new Error(`City design changed: ${find.slice(0, 60)}`);
  return html.slice(0, a) + put + html.slice(a + find.length);
}

function roadName(r: CityContent['roads'][number]) {
  return `${r.fromName} to ${r.to}`;
}

function structuredData(p: Page): string {
  const { city, c } = p;
  const url = `${SITE}/${city.id}`;
  const car = (r: CityContent['roads'][number], kind: 'sedan' | 'van') => ({
    '@type': 'Offer',
    name: kind === 'sedan' ? 'Economy sedan, up to 3 people' : 'Economy van, up to 7 people',
    price: r[kind],
    priceCurrency: p.cur,
    availability: 'https://schema.org/InStock',
    url: `${SITE}/${city.id}/transfers?from=${r.fromId}&to=${r.toId}&car=${kind}&level=economy`,
  });
  const graph = [
    { '@type': 'Organization', '@id': `${SITE}/#org`, name: 'Farvay', url: SITE, slogan: 'Go far. Arrive well.' },
    { '@type': 'WebSite', url: SITE, name: 'Farvay', potentialAction: { '@type': 'SearchAction', target: `${SITE}/search?q={q}`, 'query-input': 'required name=q' } },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: SITE },
        { '@type': 'ListItem', position: 2, name: city.name, item: url },
      ],
    },
    {
      '@type': 'TouristDestination',
      name: city.name,
      url,
      description: c.lead,
      containedInPlace: { '@type': 'Country', name: c.country },
      geo: { '@type': 'GeoCoordinates', latitude: c.geo.lat, longitude: c.geo.lng },
    },
    ...c.roads.map((r) => ({
      '@type': 'Service',
      serviceType: 'Private transfer',
      name: roadName(r),
      provider: { '@id': `${SITE}/#org` },
      areaServed: city.name,
      offers: [car(r, 'sedan'), car(r, 'van')],
    })),
    ...c.places.map((t) =>
      t.product
        ? {
            '@type': 'Product',
            name: t.name,
            description: t.about,
            offers: { '@type': 'Offer', price: t.price, priceCurrency: p.cur, availability: 'https://schema.org/InStock', url: `${SITE}/${city.id}/tickets/${t.id}` },
          }
        : { '@type': 'TouristAttraction', name: t.name, description: t.about, url: `${SITE}/${city.id}/tickets/${t.id}`, publicAccess: true },
    ),
    { '@type': 'FAQPage', mainEntity: c.faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) },
  ];
  return `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c')}</script>`;
}

function panel(p: Page): string {
  const { city, c } = p;
  const id = city.id;
  const n = esc(city.name);
  const t = c.places.find((x) => x.id === c.panel.ticket.id);
  if (!t) throw new Error(`City ${id}: the panel ticket ${c.panel.ticket.id} is not among its places`);
  return `  <div id="panel"><div class="ctabs" role="tablist" aria-label="Services in ${n}"><button type="button" role="tab" data-t="transfer" aria-selected="true">Transfers</button><button type="button" role="tab" data-t="hotel" aria-selected="false">Hotels</button><button type="button" role="tab" data-t="ticket" aria-selected="false">Tickets</button></div>
  <form class="form" data-f="transfer" novalidate method="get" action="/${id}/transfers" toolname="get_${id}_transfer_offers" tooldescription="Ask checked local drivers in ${n} for a price for a private transfer. Nothing is booked or paid."><label class="f w"><small>From</small><input id="c-from" name="from" value="${esc(c.panel.from)}" autocomplete="off"></label><label class="f"><small>To</small><input id="c-to" name="to" value="${esc(c.panel.to)}" autocomplete="off"></label><label class="f"><small>Pickup</small><span></span><input class="when" id="c-pickup" name="pickup" value="${c.panel.pickup}" toolparamdescription="Pickup date and time in ${n}, local time" type="datetime-local"></label><div class="w"><button class="btn" type="submit">Get offers</button></div></form>
  <form class="form" data-f="hotel" novalidate method="get" action="/${id}/hotels" toolname="search_${id}_hotels" tooldescription="Show hotels in ${n} with the price per night in ${p.cur}. Nothing is booked or paid." hidden><label class="f w"><small>Where</small><input name="area" value="${esc(c.panel.area)}" autocomplete="off"></label><label class="f"><small>Dates</small><span></span><input class="when" id="c-stay" name="check_in" value="${c.panel.checkIn}" toolparamdescription="Check in date. The sample stay is 3 nights." type="date"></label><label class="f"><small>Guests</small><input name="guests" value="${esc(c.panel.guests)}" autocomplete="off"></label><div class="w"><button class="btn" type="submit">See hotels</button></div></form>
  <form class="form" data-f="ticket" novalidate method="get" action="/${id}/tickets/${t.id}" hidden><div class="f w"><small>${esc(c.panel.ticket.when)}</small>${esc(c.panel.ticket.what)}</div><div class="f"><small>Leaves</small>${esc(c.panel.ticket.leaves)}</div><div class="f"><small>Price</small>${t.price} ${p.cur} per person</div><div class="w"><button class="btn" type="submit">Choose seats</button></div></form></div>
  </div>
 `;
}

function sections(p: Page): string {
  const { city, c } = p;
  const id = city.id;
  const n = esc(city.name);
  const far = Math.max(...c.roads.map((r) => r.km));
  const book = (r: CityContent['roads'][number], kind: 'sedan' | 'van') =>
    `<a class="book" href="/${id}/transfers?from=${r.fromId}&amp;to=${r.toId}&amp;car=${kind}&amp;level=economy" aria-label="Book an economy ${kind}, ${esc(roadName(r))}, ${r[kind]} ${p.cur}" data-next><em>${kind === 'sedan' ? 'Sedan' : 'Van'}</em>${money(p, r[kind])}</a>`;
  const roads = c.roads
    .map(
      (r) =>
        `<tr><th scope="row"><small>${esc(r.fromLabel)}</small>${esc(r.to)}</th><td class="far2"><i style="--w:${(r.km / far).toFixed(3)}" aria-hidden="true"></i><span>${r.km} km</span></td><td>${r.time}</td><td>${book(r, 'sedan')}</td><td>${book(r, 'van')}</td></tr>`,
    )
    .join('');
  const first = c.roads[0];
  const places = c.places
    .map(
      (t, i) =>
        `<li${i === 0 ? ' class="on"' : ''}><figure><picture><source media="(max-width:759px)" srcset="${t.img}-m.avif"><img src="${t.img}.avif" width="1200" height="800" loading="lazy" alt="${esc(t.alt)}"></picture>${t.svg}<figcaption class="${t.caption.cls}" style="${t.caption.style}">${esc(t.caption.text)}</figcaption></figure><div class="txt"><h3><button type="button" data-see>${esc(t.name)}</button></h3><p>${esc(t.about)}</p><p class="fv-muted">${esc(t.hours)}</p></div><a class="book" href="/${id}/tickets/${t.id}" aria-label="Book ${esc(t.name)}, ${t.price} ${p.cur}" data-next>Book ${money(p, t.price)}</a></li>`,
    )
    .join('');
  const m = c.stay.map;
  const pins = c.stay.areas
    .map((a, i) => `<span class="mp to${i === 0 ? ' on' : ''}" data-way="${a.id}" style="${a.pin}"><b>${esc(a.name)}, ${a.minutes} min</b></span>`)
    .join('');
  const areas = c.stay.areas
    .map(
      (a, i) =>
        `<li class="${i === 0 ? 'on' : ''}"><div class="txt"><h3><button type="button" data-area="${a.id}" aria-pressed="${i === 0}">${esc(a.name)}</button></h3><p>${esc(a.about)}</p><p class="fv-muted">${a.minutes} min from the airport</p></div><div class="end"><span class="fv-muted">from</span> <b class="az" data-azn="${a.price}">${a.price} ${p.cur}</b><span class="fv-muted">a night</span><a class="book" href="/${id}/hotels?area=${a.id}" aria-label="See hotels in ${esc(a.name)}" data-next>See hotels</a></div></li>`,
    )
    .join('');
  const months = c.weather.months
    .map((w, i) => {
      const mo = MONTHS[i]!;
      return `<li class="${w.best ? 'best' : ''}"><button type="button" data-m="${mo}: ${w.lo} to ${w.hi} °C. The sea is ${w.sea} °C. About ${w.rain} rainy day${w.rain === 1 ? '' : 's'}." aria-label="${mo}: ${w.lo} to ${w.hi} degrees, sea ${w.sea} degrees, about ${w.rain} rainy days"><span class="col2" aria-hidden="true"><i style="--a:${w.lo};--b:${w.hi}"><em>${w.hi}°</em><em>${w.lo}°</em></i></span><span class="mo" aria-hidden="true">${mo.slice(0, 3)}</span></button></li>`;
    })
    .join('');
  const events = c.weather.events.map((e) => `<li style="--m:${e.month}"><b>${esc(e.name)}</b>${esc(e.text)}</li>`).join('');
  const faq = c.faq.map((f, i) => `<details${i === 0 ? ' open' : ''}><summary>${esc(f.q)}${CHEVRON}</summary><p>${esc(f.a)}</p></details>`).join('');
  return `<section class="s lead1" id="${id}" aria-label="Prices in ${n}"><div class="wrap">
 <p class="say1">${esc(nb(p, c.lead))}</p>
 <ul class="three">
  <li><a href="#transfers"><span>Transfers</span><b>from ${money(p, min(c.roads.map((r) => r.sedan)))}</b><small>for the whole car</small></a></li>
  <li><a href="#tickets"><span>Tickets</span><b>from ${money(p, min(c.places.map((t) => t.price)))}</b><small>a person</small></a></li>
  <li><a href="#hotels"><span>Hotels</span><b>from ${money(p, min(c.stay.areas.map((a) => a.price)))}</b><small>a night</small></a></li>
 </ul>
 <p class="hint">${CHAT}<span>First time in ${n}? Tell Chista when you land, and get the whole trip in one plan. <a href="#plan">Plan my trip</a></span></p>
</div></section>

<section class="s" id="transfers" aria-labelledby="h-t"><div class="wrap">
 <h2 class="big" id="h-t">Fixed prices on the usual roads</h2><p class="sub">Press a price to book it now. It is for a whole Economy car, and the same in both directions.</p>
 <table class="roads" id="roads"><thead><tr><th scope="col">Trip</th><th scope="col">Distance</th><th scope="col">Time</th><th scope="col"><img src="/assets/baku/p/car-sedan.webp" width="108" height="41" loading="lazy" alt="">Economy sedan<small>up to 3 people</small></th><th scope="col"><img src="/assets/baku/p/car-van.webp" width="108" height="41" loading="lazy" alt="">Economy van<small>up to 7 people</small></th></tr></thead><tbody>${roads}</tbody></table>
 <p class="after">Want more room or a newer car? <a href="/${id}/transfers?from=${first?.fromId}&amp;to=${first?.toId}&amp;car=sedan&amp;level=comfort" data-next>See Comfort, Premium and SUVs</a></p>
 <p class="after">Going somewhere else? <a href="#top" data-svc="transfer">Ask local drivers for their price</a></p>
</div></section>

<section class="s" id="tickets" aria-labelledby="h-s"><div class="wrap">
 <h2 class="big" id="h-s">See it with a ticket in your pocket</h2><p class="sub">One price for each person, paid before you go.</p>
 <ul class="see" id="see">${places}</ul>
</div></section>

<section class="s" id="hotels" aria-labelledby="h-h"><div class="wrap">
 <h2 class="big" id="h-h">${esc(c.stay.heading)}</h2><p class="sub">Choose an area to see the road from the airport.</p>
 <div class="stay"><figure class="map" id="map"><picture><source media="(max-width:759px)" srcset="${m.img}-m.avif"><img src="${m.img}.avif" width="${m.width}" height="${m.height}" loading="lazy" decoding="async" alt="${esc(m.alt)}"></picture>${m.svg}<div aria-hidden="true">${pins}<span class="mp from" style="${m.airport.style}"><b>${esc(m.airport.label)}</b></span></div></figure><ul class="areas" id="areas">${areas}</ul></div>
</div></section>

<section class="s" id="when" aria-labelledby="h-w"><div class="wrap">
 <h2 class="big" id="h-w">${esc(c.weather.heading)}</h2><p class="sub">Warm days, little rain. Low and high temperature for a usual day, in °C.</p>
 <div class="year"><ol class="months" id="months">${months}</ol>
 <p class="mnow" id="mnow" role="status"></p>
 <ul class="events">${events}</ul></div>
</div></section>

<section class="plan" id="plan" aria-labelledby="h-p"><div class="wrap">
 <div><h2 class="big" id="h-p">Send one message, get the whole trip</h2><p>Chista meets your flight with a driver, finds rooms for your nights and adds the tickets you want. You see one plan with one total. Nothing is booked before you say yes.</p></div>
 <form id="planForm" method="get" action="/${id}/plan" novalidate toolname="plan_${id}_trip" tooldescription="Get one plan for a whole trip to ${n}: a transfer timed to the landing, hotels and tickets, with one total in ${p.cur}. Nothing is booked or paid.">
  <div class="fv-control"><label class="fv-label" for="p-flight">Flight number, if you have it</label><input class="fv-input" id="p-flight" name="flight" autocomplete="off" autocapitalize="characters"></div>
  <div class="fv-control"><label class="fv-label" for="p-date">You land on</label><input class="fv-input" id="p-date" name="arrive" type="date" required></div>
  <div class="fv-control"><label class="fv-label" for="p-nights">Nights</label><input class="fv-input" id="p-nights" name="nights" type="number" inputmode="numeric" min="1" max="60" value="3" required></div>
  <div class="fv-control"><label class="fv-label" for="p-people">People</label><input class="fv-input" id="p-people" name="people" type="number" inputmode="numeric" min="1" max="50" value="2" required></div>
  <div class="fv-control w"><label class="fv-label" for="p-wish">Anything you would like</label><input class="fv-input" id="p-wish" name="wishes" autocomplete="off" placeholder="${esc(c.planExample)}"></div>
  <p class="fv-error msg w" id="planMsg" role="alert" hidden></p>
  <button class="fv-btn fv-btn--primary w" type="submit">Plan my trip</button>
 </form>
</div></section>

<section class="s" id="know" aria-labelledby="h-k"><div class="wrap know">
 <h2 class="big" id="h-k">Good to know before you fly</h2><div class="faq">${faq}</div>
</div></section>
`;
}

/** The city page's HTML from the approved frame (`design`, as stored) and the city's content. */
export function renderCityPage(design: string, city: City, c: CityContent): string {
  const cur = countryOf(city).currency;
  const p: Page = { city, c, cur };
  const n = esc(city.name);
  const at = design.indexOf('<body');
  let head = design.slice(0, at);
  let body = design.slice(at);
  head = swap(head, '<script type="application/ld+json">', '\n<style', structuredData(p));
  head = swap(head, '<title>', '\n', `<title>${n}: transfers, hotels and tickets | Farvay</title>`);
  head = swap(head, '<meta name="description"', '\n', `<meta name="description" content="${esc(nb(p, c.lead))} See fixed prices for transfers, tickets and hotels in ${n}, without an account.">`);
  head = swap(head, '<link rel="alternate" type="text/markdown"', '\n', `<link rel="alternate" type="text/markdown" href="/${city.id}.md" title="This page as plain text">`);

  body = swap(body, '<a class="skip" href="#', '">', `<a class="skip" href="#${city.id}`);
  body = swap(body, '<section class="hero" id="top" aria-label="', '">', `<section class="hero" id="top" aria-label="${n} and booking`);
  if (c.scene !== null) body = swap(body, '\n<div id="scene">', '\n</div>\n  <div id="panel">', c.scene);
  else if (city.id !== DEFAULT_CITY) throw new Error(`City ${city.id} needs its own scene`);
  body = swap(body, '  <div id="panel">', '<a class="fv-btn fv-btn--icon more"', panel(p));
  body = swap(body, '<a class="fv-btn fv-btn--icon more" href="#', '"><svg', `<a class="fv-btn fv-btn--icon more" href="#${city.id}" aria-label="More about ${n}`);
  body = swap(body, '<section class="s lead1"', '</main>', sections(p));
  body = swap(body, '<small>Photos:', '</small>', `<small>${esc(c.credits)}`);

  // The page script: addresses, the city's clock and sun, and its currency.
  const s = body.lastIndexOf('<script>');
  let script = body.slice(s);
  script = script.replaceAll("'/baku/", `'/${city.id}/`);
  // The approved design runs on the launch city's clock.
  script = once(script, `timeZone:'${cityOf(DEFAULT_CITY).zone}'`, `timeZone:'${city.zone}'`);
  script = script.replaceAll('Math.sin(40.37*r)', `Math.sin(${c.sun.lat}*r)`).replaceAll('Math.cos(40.37*r)', `Math.cos(${c.sun.lat}*r)`);
  script = once(script, '+49.87-180', `+${c.sun.lng}-180`);
  script = swap(script, 'const RATE=', ';', `const RATE=${c.rates}`);
  script = script.replaceAll("'AZN'", `'${cur}'`).replaceAll("' AZN'", `' ${cur}'`).replaceAll("You pay in AZN'", `You pay in ${cur}'`);
  body = body.slice(0, s) + script;
  if (cur !== 'AZN')
    body = body
      .replace(new RegExp(`<option value="${cur}">${cur}</option>`, 'g'), '')
      .replaceAll('<option value="AZN">AZN</option>', `<option value="${cur}">${cur}</option>`)
      .replaceAll('You pay in AZN.', `You pay in ${cur}.`);
  return head + body;
}

/** The city page as plain text, for agents (the same facts as the page). */
export function renderCityText(city: City, c: CityContent): string {
  const cur = countryOf(city).currency;
  const id = city.id;
  const a = (r: CityContent['roads'][number], kind: 'sedan' | 'van') => `[${r[kind]} ${cur}](/${id}/transfers?from=${r.fromId}&to=${r.toId}&car=${kind}&level=economy)`;
  return `# ${city.name}, ${c.country}

${c.lead} Farvay sells transfers, hotels and tickets in ${city.name}. Prices are final and in ${c.currencyName} (${cur}). You can see every price without an account.

## Private transfers, fixed prices

The price is for the whole car, the same in both directions.

| From | To | Distance | Time | Economy sedan, up to 3 | Economy van, up to 7 |
|---|---|---|---|---|---|
${c.roads.map((r) => `| ${r.fromName} | ${r.to} | ${r.km} km | ${r.time} | ${a(r, 'sedan')} | ${a(r, 'van')} |`).join('\n')}

For any other trip, ask local drivers for offers: \`/${id}/transfers?from=&to=&pickup=YYYY-MM-DDTHH:MM\`

## Tickets, fixed prices

${c.places.map((t) => `- [${t.name}](/${id}/tickets/${t.id}): ${t.price} ${cur} per person. ${t.about} ${t.hours}.`).join('\n')}

## Hotels by area

${c.stay.areas.map((h) => `- [${h.name}](/${id}/hotels?area=${h.id}): from ${h.price} ${cur} a night. ${h.about} ${h.minutes} min from the airport.`).join('\n')}

## Weather by month

| Month | Low | High | Sea | Rainy days |
|---|---|---|---|---|
${c.weather.months.map((w, i) => `| ${MONTHS[i]} | ${w.lo} °C | ${w.hi} °C | ${w.sea} °C | ${w.rain} |`).join('\n')}

Events: ${c.weather.events.map((e) => e.md).join(' ')}

## Plan a whole trip in one request

\`/${id}/plan?flight=&arrive=YYYY-MM-DD&nights=&people=&wishes=\` returns one plan with a transfer timed to the landing, hotels and tickets. Nothing is booked before the customer says yes.

## Good to know

${c.faq.map((f) => `### ${f.q}\n\n${f.a}`).join('\n\n')}

`;
}
