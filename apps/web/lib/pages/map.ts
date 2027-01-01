import { action, bakuMap, facts, FROM, LAYERS, metres, minutes, steps, type MapPlace } from '@/lib/baku-map';
import { BRAND, logoSvg, withBrand } from '@/lib/brand';
import { htmlResponse, markdownResponse } from '@/lib/design';
import { type City } from '@/lib/destinations';
import { SITE_URL } from '@/lib/site';

// The city map (ADR 0029; the places and walks so far are the launch city's, lib/baku-map): every place, its facts and the walk there are in the page's own text, so people without
// scripts and AI agents read the same as the map shows. The script adds the map, the layers and choosing a place.

const IC: Record<string, string> = {
  tower: 'M5 21h14M8 21V9l-1.5-4h11L16 9v12M10.5 21v-4a1.5 1.5 0 0 1 3 0v4M8 9h8',
  museum: 'M3 9.5l9-5.5 9 5.5v1.5H3zM6 11v7M10 11v7M14 11v7M18 11v7M3 20h18',
  me: 'M12 2v3M12 19v3M2 12h3M19 12h3M12 7a5 5 0 1 0 0 10a5 5 0 0 0 0-10z',
  view: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6a3 3 0 0 0 0-6z',
  metro: 'M5 18V6l7 8 7-8v12',
  bus: 'M6 4h12a2 2 0 0 1 2 2v10H4V6a2 2 0 0 1 2-2zM4 11h16M8 16v3M16 16v3',
  funi: 'M3 18L21 8M8.5 16.5v-4.4l7-3.9v4.4z',
  atm: 'M3 7h18v10H3zM12 10v4M10 12h4',
  plus: 'M12 5v14M5 12h14',
  info: 'M12 7.5h.01M11 11h1v6h1',
  shield: 'M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z',
  food: 'M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M16 3c-2 2-2 6 0 8v10',
  bag: 'M5 8h14l-1 12H6zM9 8V6a3 3 0 0 1 6 0v2',
  wc: 'M7 4v16M17 4v16M4 12h6M14 12h6',
  walk: 'M13 5a1.5 1.5 0 1 0 0-.01M9 21l2-6-2-2 1-5 3 3 3 1M10 8l-3 2v3M13 15l2 6',
  left: 'M9 6l-5 5 5 5M4 11h9a6 6 0 0 1 6 6v2',
  right: 'M15 6l5 5-5 5M20 11h-9a6 6 0 0 0-6 6v2',
  straight: 'M12 20V5M6 11l6-6 6 6',
  arrive: 'M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11zM12 8a2.5 2.5 0 1 0 0 5a2.5 2.5 0 0 0 0-5z',
};
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const icon = (n: string, size = 22) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${IC[n] ?? IC.info}"/></svg>`;

function row(p: MapPlace) {
  const pic = p.ph
    ? `<img src="${p.ph}" alt="" width="72" height="56" loading="lazy">`
    : `<span class="ico" aria-hidden="true">${icon(p.ic, 24)}</span>`;
  return `<li data-g="${p.g}"><a class="row" href="#place-${p.id}">${pic}<span class="t"><b>${esc(p.n)}</b><span>${esc(p.sub)}</span></span>${p.from ? `<span class="tag">from ${p.from} AZN</span>` : ''}</a></li>`;
}

function article(p: MapPlace) {
  const m = bakuMap();
  const f = facts(p);
  const a = action(p);
  const r = m.routes[p.id];
  const ways = (Object.keys(FROM) as (keyof typeof FROM)[])
    .map((from) => [from, m.routes[from === 'me' ? p.id : `metro1>${p.id}`]] as const)
    .filter((w): w is readonly [keyof typeof FROM, NonNullable<typeof r>] => !!w[1]);
  const walk = ways.length
    ? `<details class="dir"><summary>${icon('walk', 18)}Directions</summary><section class="way" aria-labelledby="w-${p.id}"><h3 id="w-${p.id}">The way there, on foot</h3>${
        `<form class="startbox" role="search" hidden><label for="s-${p.id}">Start from</label><div class="row2"><div class="combo"><input id="s-${p.id}" role="combobox" aria-expanded="false" aria-autocomplete="list" aria-controls="sug-${p.id}" autocomplete="off" placeholder="Search a place"><ul class="sug" id="sug-${p.id}" role="listbox" aria-label="Places to start from" hidden></ul></div><button type="button" data-me>${icon('me', 16)}Where I am</button></div></form><p class="here" role="status" hidden></p>`
      }${ways
        .map(
          ([from, w], i) =>
            `<div class="w${i === 0 ? ' on' : ''}" data-way="${from}"><p class="walk"><span class="pill">${minutes(w.s)} walk · ${metres(w.m)}</span> <span class="muted">from ${FROM[from]}</span></p><ol class="steps">${steps(p, w, from)
              .map((q) => `<li>${icon(q.kind)}<span>${esc(q.text)}</span><span class="muted">${q.dist}</span></li>`)
              .join('')}</ol></div>`,
        )
        .join('')}<p class="later">On the website the map shows the way once; it does not follow you. Your position is asked only when you press Directions and is never sent to ${BRAND}. Spoken turn-by-turn on the street comes with the ${BRAND} app.</p></section></details>`
    : '';
  return `<article class="place" id="place-${p.id}" aria-labelledby="h-${p.id}" data-id="${p.id}"><a class="back" href="#">${icon('left', 18)}All places</a>${
    p.ph ? `<img class="ph" src="${p.ph}" alt="${esc(p.alt ?? '')}" width="900" height="560" loading="lazy">` : ''
  }<div><h2 id="h-${p.id}">${esc(p.n)}</h2><p class="muted">${esc(p.sub)}</p></div>${p.about ? `<p class="about">${esc(p.about)}</p>` : ''}${
    f.length ? `<dl class="facts">${f.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : ''
  }${p.hours ? (p.real ? '<span class="badge ok">Checked December 2026</span>' : '<span class="badge">Sample times and prices</span>') : ''}<a class="cta" href="${a.href}">${esc(a.label)}</a>${walk}</article>`;
}

const STYLE = `@font-face{font-family:Onest;src:url(/assets/fonts/onest.woff2) format("woff2");font-weight:100 900;unicode-range:U+0000-00FF,U+2000-206F,U+2190-22FF;font-display:swap}
@font-face{font-family:"Onest Ext";src:url(/assets/fonts/onest-ext.woff2) format("woff2");font-weight:100 900;unicode-range:U+0100-02BA,U+1E00-1E9F,U+20A0-20C0;font-display:swap}
:root{--ink:#0B1B3F;--muted:#4C5A78;--line:#DDE3EC;--sunken:#EEF2F8;--gold:#F5AB1E;--font:"Onest","Onest Ext",system-ui,-apple-system,"Segoe UI",sans-serif}
[hidden]{display:none!important}*{box-sizing:border-box}html,body{margin:0;height:100%}body{font:400 16px/24px var(--font);color:var(--ink);background:#fff;display:flex;flex-direction:column}
a{color:var(--ink)}button{font:inherit;color:inherit;border:0;background:none;padding:0;cursor:pointer}
:focus-visible{outline:3px solid #1F5FD0;outline-offset:2px}
.vh{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.bar{flex:none;height:64px;display:flex;align-items:center;gap:28px;padding:0 28px;box-shadow:0 1px 0 #E8ECF3;position:relative;z-index:3;background:#fff}
.bar .logo{height:30px;width:auto;display:block}.bar nav{flex:1;display:flex;gap:24px;font-weight:500}.bar nav a{text-decoration:none;white-space:nowrap}
.bar nav a[aria-current]{font-weight:650;box-shadow:0 2px 0 var(--ink)}.bar nav .end{margin-left:auto}
.app{flex:1;min-height:0;display:flex}
#panel{flex:none;width:440px;overflow-y:auto;padding:28px 28px 20px;display:flex;flex-direction:column;gap:14px}
h1{margin:0;font-size:30px;line-height:1.2;font-weight:650;letter-spacing:-.02em}h2{margin:0;font-size:30px;line-height:1.2;font-weight:650;letter-spacing:-.02em}
h3{margin:0;font-size:20px;line-height:26px;font-weight:650;letter-spacing:-.015em}.muted{color:var(--muted)}p{margin:0}
.chips{display:flex;flex-wrap:wrap;gap:8px}.chips button{display:flex;align-items:center;gap:6px;height:44px;padding:0 14px;border-radius:22px;font-weight:600;font-size:15px;background:#fff;box-shadow:0 0 0 1px rgba(11,27,63,.06),0 2px 8px rgba(11,27,63,.12)}
.chips button[aria-pressed=true]{background:var(--ink);color:#fff}.chips button[aria-pressed=true]::before{content:"✓"}
.list{list-style:none;margin:0;padding:0}.row{display:flex;align-items:center;gap:14px;min-height:72px;padding:8px 0;border-top:1px solid var(--line);text-decoration:none}.row:hover{background:#F4F6FA}
.row img,.row .ico{flex:none;width:72px;height:56px;border-radius:14px;object-fit:cover}.row .ico{background:var(--sunken);display:flex;align-items:center;justify-content:center;color:var(--muted)}
.row .t{flex:1;min-width:0}.row b{display:block;font-weight:600;font-size:17px}.row .t span{display:block;color:var(--muted);font-size:15px;line-height:21px}.row .tag{flex:none;font-weight:600;font-size:15px}
.place{display:flex;flex-direction:column;gap:14px;padding-top:8px}.back{align-self:flex-start;display:flex;align-items:center;gap:6px;min-height:44px;font-weight:600;text-decoration:none}
.ph{width:100%;height:216px;border-radius:16px;object-fit:cover;display:block}.about{font-size:17px;line-height:26px}
.facts{margin:0;border-bottom:1px solid var(--line)}.facts div{display:flex;gap:12px;padding:9px 0;border-top:1px solid var(--line)}.facts dt{flex:none;width:104px;color:var(--muted)}.facts dd{margin:0;flex:1}
.badge{align-self:flex-start;padding:4px 12px;border-radius:14px;background:#E5EDFA;color:#1F4E9E;font-size:13px;font-weight:600}.badge.ok{background:#E3F1EC;color:#0F6B52}
.cta{display:flex;align-items:center;justify-content:center;height:56px;border-radius:28px;background:var(--ink);color:#fff;font-weight:600;font-size:17px;text-decoration:none;box-shadow:0 1px 2px rgba(11,27,63,.24),0 8px 18px rgba(11,27,63,.18)}
.dir>summary{display:flex;align-items:center;justify-content:center;gap:8px;min-height:48px;padding:0 20px;border-radius:24px;background:#fff;box-shadow:0 1px 2px rgba(11,27,63,.1),0 4px 12px rgba(11,27,63,.1);font-weight:600;cursor:pointer;list-style:none}.dir>summary::-webkit-details-marker{display:none}.dir[open]>summary{margin-bottom:10px}
.way{display:flex;flex-direction:column;gap:10px;padding-top:6px}.from{display:flex;gap:4px;padding:4px;border-radius:24px;background:#E7ECF6}
.from button{flex:1;min-height:44px;padding:4px 6px;border-radius:20px;font-weight:600;font-size:14px;line-height:18px}.from button[aria-checked=true]{background:#fff;box-shadow:0 1px 2px rgba(11,27,63,.1),0 4px 12px rgba(11,27,63,.1)}
.walk{display:flex;flex-wrap:wrap;align-items:center;gap:8px}.pill{padding:4px 12px;border-radius:14px;background:#FEF1D6;color:#7F5200;font-weight:600}
.steps{margin:0;padding:0;list-style:none}.steps li{display:flex;align-items:center;gap:12px;min-height:48px;padding:4px 0;border-top:1px solid var(--line)}.steps li span:first-of-type{flex:1}
.later{padding:14px 16px;border-radius:20px;background:var(--sunken)}.startbox{display:flex;flex-direction:column;gap:6px}.startbox label{font-weight:600;font-size:14px}.startbox .row2{display:flex;gap:8px}.combo{position:relative;flex:1;min-width:0}.sug{position:absolute;left:0;right:0;top:calc(100% + 6px);z-index:20;margin:0;padding:6px;list-style:none;border-radius:20px;background:#fff;box-shadow:0 2px 6px rgba(11,27,63,.12),0 12px 32px rgba(11,27,63,.16);max-height:300px;overflow:auto}.sug li{display:flex;flex-direction:column;justify-content:center;min-height:48px;padding:4px 12px;border-radius:14px;cursor:pointer}.sug li span{font-size:13px;color:var(--muted)}.sug li[aria-selected=true],.sug li:hover{background:var(--sunken)}.startbox input{width:100%;min-width:0;min-height:48px;padding:0 16px;border:0;border-radius:24px;background:#fff;box-shadow:0 1px 2px rgba(11,27,63,.08),0 4px 12px rgba(11,27,63,.08);font:inherit}.startbox input[aria-invalid=true]{box-shadow:inset 0 0 0 2px #B42318}.startbox button{display:flex;align-items:center;gap:6px;min-height:48px;padding:0 14px;border-radius:24px;background:#E7ECF6;font-weight:600;white-space:nowrap}.here{display:flex;flex-wrap:wrap;align-items:center;gap:8px}.here .small{flex-basis:100%;font-size:14px}.here .steps{flex-basis:100%}.here .steps li{min-height:40px}
footer{margin-top:auto;padding-top:14px;border-top:1px solid var(--line);color:var(--muted);font-size:13px;line-height:19px}footer p+p{margin-top:6px}
#map{flex:1;position:relative;overflow:hidden;background:#EDF0F4}
.stage{position:absolute;inset:0;touch-action:none;user-select:none;cursor:grab}.stage.drag{cursor:grabbing}
.world{position:absolute;left:0;top:0;width:3600px;height:3600px;transform-origin:0 0;transition:transform .55s cubic-bezier(.3,.1,.2,1)}.drag .world,.drag .pin{transition:none}
.world img{position:absolute;display:block}
.pin{position:absolute;left:-22px;top:-22px;width:44px;height:44px;display:flex;align-items:center;justify-content:center;transition:transform .55s cubic-bezier(.3,.1,.2,1)}
.dot{display:flex;align-items:center;justify-content:center;border-radius:50%;box-shadow:0 0 0 1px rgba(11,27,63,.08),0 2px 6px rgba(11,27,63,.28);background:#fff}
.lab{position:absolute;left:50%;transform:translateX(-50%);padding:2px 8px;border-radius:10px;background:rgba(255,255,255,.94);font:600 13px/18px var(--font);white-space:nowrap;box-shadow:0 1px 3px rgba(11,27,63,.18);pointer-events:none}
.start{position:absolute;left:0;top:0;z-index:6;pointer-events:none}.start i{position:absolute;left:-9px;top:-9px;width:18px;height:18px;border-radius:50%;background:var(--ink);border:3px solid #fff;box-shadow:0 2px 6px rgba(11,27,63,.4)}
.credit{position:absolute;left:12px;bottom:12px;z-index:8;padding:3px 9px;border-radius:10px;background:rgba(255,255,255,.84);font-size:13px;line-height:18px;text-decoration:none}
.zoom{position:absolute;right:12px;bottom:12px;z-index:8;display:flex;flex-direction:column;gap:8px}.zoom button{width:44px;height:44px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:#fff;box-shadow:0 0 0 1px rgba(11,27,63,.05),0 1px 2px rgba(11,27,63,.08),0 6px 18px rgba(11,27,63,.08)}
#gmap{position:absolute;inset:0}
.js .place:not(.on),.js .home.off,.js .w:not(.on){display:none}.w{display:flex;flex-direction:column;gap:10px}html:not(.js) #map{display:none}
@media (max-width:899px){.bar{height:56px;padding:0 16px;gap:16px}.bar .logo{height:26px}.bar nav{gap:14px;overflow-x:auto;font-size:15px}.bar nav .end,.bar nav .wide{display:none}
.app{flex-direction:column}#map{flex:none;height:290px;order:-1}#panel{width:auto;flex:1;padding:16px}h1,h2{font-size:24px}.ph{height:170px}}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}`;

export function mapPage(city: City): Response {
  const m = bakuMap();
  const shown = m.places;
  const googleKey = process.env.GOOGLE_MAPS_BROWSER_KEY ?? '';
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebPage', name: 'Baku on one map', url: `${SITE_URL}/${city.id}/map`, description: 'Sights, food, metro and the things you need in central Baku, with the walk between them.' },
      {
        '@type': 'ItemList',
        name: 'Places on the Baku map',
        itemListElement: shown
          .filter((p) => p.g === 'sight' || p.g === 'eat' || p.g === 'shop')
          .map((p, i) => ({
            '@type': 'ListItem',
            position: i + 1,
            item: {
              '@type': p.g === 'sight' ? 'TouristAttraction' : p.g === 'eat' ? 'Restaurant' : 'Store',
              name: p.n,
              description: p.about ?? p.sub,
              url: `${SITE_URL}/${city.id}/map#place-${p.id}`,
              ...(p.lat ? { geo: { '@type': 'GeoCoordinates', latitude: p.lat, longitude: p.lon } } : {}),
              ...(p.ticket ? { offers: { '@type': 'Offer', price: p.from, priceCurrency: 'AZN', url: `${SITE_URL}/${city.id}/tickets/${p.ticket}` } } : {}),
            },
          })),
      },
    ],
  };
  const page = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Baku on one map: sights, food, metro and the walk between them | ${BRAND}</title>
<meta name="description" content="A map of central Baku: Maiden Tower, the Old City, the Boulevard, metro, food and essentials, with opening hours, prices and the walking way to each place.">
<link rel="canonical" href="${SITE_URL}/${city.id}/map"><link rel="alternate" type="text/markdown" href="/${city.id}/map.md">
<style>${STYLE}</style>
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
<script>document.documentElement.classList.add('js')</script></head><body>
<header class="bar"><a href="/">${logoSvg().replace('<svg', `<svg class="logo" role="img" aria-label="${BRAND}"`)}</a><nav aria-label="Main"><a class="wide" href="/#places">Destinations</a><a href="/plan">Trip planner</a><a href="/account#trips">My trips</a><a class="end" href="/account#partners">Partner with us</a></nav></header>
<div class="app">
<main id="panel">
<section class="home" aria-labelledby="h-map">
<div><h1 id="h-map">Baku on one map</h1><p class="muted" style="margin-top:6px">Sights, food, metro and the things you need, with the way between them.</p></div>
<div class="chips" role="group" aria-label="Show on the map" hidden>${LAYERS.map(([k, n]) => `<button type="button" aria-pressed="${k !== 'need' && k !== 'shop'}" data-layer="${k}">${n}</button>`).join('')}</div>
<ul class="list">${shown.map(row).join('')}</ul>
</section>
${shown.map(article).join('\n')}
<footer><p>Photos: Zulfugar Karimov, isgandar Ganbarov and Tahir Xəlfəquliyev (Pexels); Sefer azeri and Diego Delso (<a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>), President.az (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>), shankar s. (<a href="https://creativecommons.org/licenses/by/2.0/">CC BY 2.0</a>) and Peretz Partensky (<a href="https://creativecommons.org/licenses/by-sa/2.0/">CC BY-SA 2.0</a>), each photo cropped, via Wikimedia Commons.</p><p>Map and walking ways: a stand-in drawn from <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> data (ODbL) through <a href="https://openfreemap.org">OpenFreeMap</a> and <a href="https://openmaptiles.org">OpenMapTiles</a>, walks by OSRM, and walks from any start worked out in your browser on OpenStreetMap’s walking ways. Hours and prices are samples, except where a place says “Checked December 2026”.</p></footer>
</main>
<div id="map" aria-label="Map of central Baku">
<div class="stage" role="application" aria-label="Map of central Baku. Drag to move, or use the zoom buttons.">
<div class="world"><img class="outer" src="/assets/map/outer.webp" alt="" fetchpriority="low" decoding="async" draggable="false" width="4000" height="4000" style="left:-3200px;top:-3200px;width:10000px;height:10000px"><img src="/assets/map/base.webp" alt="" draggable="false" width="3600" height="3600" style="left:0;top:0;width:3600px;height:3600px"><img class="near" src="/assets/map/near.webp" alt="" draggable="false" loading="lazy" style="left:${m.near[0] + 1000}px;top:${m.near[1] + 1000}px;width:1600px;height:1600px;opacity:0"><svg width="3600" height="3600" viewBox="0 0 3600 3600" aria-hidden="true" style="position:absolute;left:0;top:0;overflow:visible"><path class="case" fill="none" stroke="#0B1B3F" stroke-opacity=".55" stroke-linecap="round" stroke-linejoin="round"/><path class="line" fill="none" stroke="#F5AB1E" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
<div class="pins"></div><div class="start" hidden><i></i><span class="lab" style="top:-34px"></span></div>
</div>
<a class="credit" href="https://www.openstreetmap.org/copyright">Stand-in map © OpenStreetMap</a>
<div class="zoom"><button type="button" aria-label="Zoom in" data-zoom="1">${icon('plus', 20)}</button><button type="button" aria-label="Zoom out" data-zoom="-1"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14"/></svg></button></div>
</div>
</div>
<script>window.BAKU_MAP=${JSON.stringify({ ...m, googleKey, icons: IC }).replace(/</g, '\\u003c')}</script><script src="/live/walk.js" defer></script><script src="/live/map.js" defer></script>
</body></html>`;
  return htmlResponse(withBrand(page));
}

// The city map as text (ADR 0029): every place, its facts, the main action and the walk there.
export function mapText(city: City): Response {
  const m = bakuMap();
  const out = [
    '# Baku on one map',
    '',
    `Sights, food, metro and the things you need in central Baku, with the way between them. Page: ${SITE_URL}/${city.id}/map`,
    '',
    `Each place has its own address: ${SITE_URL}/${city.id}/map#place-<id>. Walks start at ${FROM.me}; for some places also at ${FROM.metro1}. The website shows the way and the steps; it never asks where you are. Hours and prices are samples, except where a place says "checked December 2026".`,
  ];
  for (const [g, name] of LAYERS) {
    out.push('', `## ${name}`);
    for (const p of m.places.filter((q) => q.g === g)) {
      const a = action(p);
      out.push('', `### ${p.n}`, '', `${p.sub}. Address: ${SITE_URL}/${city.id}/map#place-${p.id}`);
      if (p.about) out.push('', p.about);
      const f = facts(p);
      if (f.length) out.push('', ...f.map(([k, v]) => `- ${k}: ${v}`));
      if (p.hours) out.push(`- ${p.real ? 'Checked December 2026' : 'Sample times and prices'}`);
      out.push('', `[${a.label}](${SITE_URL}${a.href})`);
      for (const from of ['me', 'metro1'] as const) {
        const r = m.routes[from === 'me' ? p.id : `metro1>${p.id}`];
        if (!r) continue;
        out.push('', `On foot from ${FROM[from]}: ${minutes(r.s)}, ${metres(r.m)}.`, '');
        steps(p, r, from).forEach((s, i) => out.push(`${i + 1}. ${s.text}${s.dist ? ` (${s.dist})` : ''}`));
      }
    }
  }
  out.push('', `Spoken turn-by-turn on the street comes with the ${BRAND} app.`, '', 'Map data © OpenStreetMap contributors (ODbL); walks by OSRM.', '');
  return markdownResponse(out.join('\n'));
}
