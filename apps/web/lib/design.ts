import fs from 'node:fs';
import path from 'node:path';
import { SOCIAL, withBrand } from './brand';
import { countryOf, currencyOf, DEFAULT_CITY, offers, type City } from './destinations';
import { withOwnAddress } from './site';
import { TOURS, tourCity } from './tours';

/**
 * Approved page designs, imported as they are by scripts/import-design.mjs.
 * They are served as finished HTML so the approved look, speed and behaviour stay exactly the same.
 * They become React components screen by screen when the backend connects to them.
 */
export type DesignName = 'home' | 'baku' | 'transfers' | 'hotels' | 'tickets' | 'account' | 'partner' | 'admin' | 'planner' | 'tours' | 'events' | 'community' | 'rent';

const dir = path.join(process.cwd(), 'designs');

export function readDesign(name: DesignName, ext: 'html' | 'md' = 'html'): string {
  return finishDesign(rawDesign(name, ext), ext);
}

/** A design file as imported, before the serve-time changes (brand, own address, live menu). */
export function rawDesign(name: DesignName, ext: 'html' | 'md' = 'html'): string {
  return fs.readFileSync(path.join(dir, `${name}.${ext}`), 'utf8');
}

/** The serve-time changes every design gets: the brand, Ride2Room's own address, and the live menu. */
export function finishDesign(text: string, ext: 'html' | 'md' = 'html'): string {
  const out = withBrand(withOwnAddress(text));
  return ext === 'html' ? withLiveMenu(out) : out;
}

/**
 * A city's own version of a page design (ADR 0053). The files in designs/ are the launch city's; another city's version
 * of the same page lives in designs/<city>/ and is imported the same way. A city without its own version has no page.
 */
export function hasCityDesign(city: string, name: DesignName, ext: 'html' | 'md' = 'html'): boolean {
  return fs.existsSync(cityDesignPath(city, name, ext));
}

export function readCityDesign(city: string, name: DesignName, ext: 'html' | 'md' = 'html'): string {
  if (city === DEFAULT_CITY) return readDesign(name, ext);
  const text = withBrand(withOwnAddress(fs.readFileSync(cityDesignPath(city, name, ext), 'utf8')));
  return ext === 'html' ? withLiveMenu(text) : text;
}

function cityDesignPath(city: string, name: DesignName, ext: 'html' | 'md') {
  if (!/^[a-z][a-z0-9-]*$/.test(city)) throw new Error(`Bad city id: ${city}`);
  return city === DEFAULT_CITY ? path.join(dir, `${name}.${ext}`) : path.join(dir, city, `${name}.${ext}`);
}

const TOURS_FROM = Math.min(...TOURS.flatMap((t) => (t.group ? [t.group.price] : [])));

/**
 * The tours and the trip planner are live now, but the pages designed before them say "Trip planner, Soon" and have no
 * tours. At serve time (the designs stay as approved): the top menu and the phone menu link to the planner on every page,
 * and the Baku page and Home list tours beside the other services (Del: tours are not in the menu). The design thread should take these into the sources.
 */
export function withLiveMenu(html: string): string {
  // Del 2026-12-31: tours stay out of the menu (they are among the services beside the search); the planner is in it.
  const both = '<a href="/plan">Trip planner</a>';
  const bothLi = '<li><a href="/plan">Trip planner</a></li>';
  let out = html
    // Some pages link to the site by its full address; the menu fixes below look for the short ones.
    .replace(/(<a\b[^>]*?\shref=")https:\/\/ride2room\.com\//g, '$1/')
    // Design notes that are not true on the live site: codes are real, the bank page is a test stand-in.
    .replaceAll('<p class="fv-help">This is a sample: any 6 digits work.</p>', '')
    // One size list everywhere (lib/transfers BAG_SIZES): extra large is up to 85 × 58 × 34 cm, bigger is a special item.
    .replaceAll('Over 78 × 52 × 31 cm', 'Up to 85 × 58 × 34 cm')
    .replaceAll('over 78 × 52 × 31 cm', 'up to 85 × 58 × 34 cm')
    .replaceAll('In this design you choose how it ends.', 'Test payment: no real money moves. Choose how it ends.')
    .replaceAll('<a class="dim" href="/trip-planner" data-later="Trip planner">Trip planner <span class="soon">Soon</span></a>', both)
    .replaceAll('<li><a href="/trip-planner" data-later="Trip planner">Trip planner <span class="fv-badge">Soon</span></a></li>', bothLi)
    // Home
    .replaceAll('<button class="dim" type="button" data-do="plan">Trip planner <span class="soon">Soon</span></button>', both)
    .replaceAll('<li><button type="button" data-do="plan">Trip planner <span class="fv-badge">Soon</span></button></li>', bothLi);
  // The design's own list of pages for review is not part of the site.
  if (out.includes('<details class="rev')) out = withHead(out, '<style>details.rev,details.rev2{display:none!important}</style>');
  // The tours page: no Tours in its own menu either, and the planner in its phone menu
  if (out.includes('<a href="#start" aria-current="page">Tours</a>')) {
    out = out.replace('<a href="#start" aria-current="page">Tours</a>', '');
    out = out.replace(
      '<ul><li><a href="/#places">Destinations</a></li><li><a href="/account#trips">',
      '<ul><li><a href="/#places">Destinations</a></li><li><a href="/plan">Trip planner</a></li><li><a href="/account#trips">',
    );
  }
  // Baku: tours beside transfers, tickets and hotels
  const hotels = '<li><a href="#hotels"><span>Hotels</span>';
  const at = out.indexOf(hotels);
  if (at !== -1) {
    const end = out.indexOf('</li>', at) + 5;
    out =
      out.slice(0, end) +
      ` <li><a href="/baku/tours"><span>Tours</span><b>from <span class="az" data-azn="${TOURS_FROM}">${TOURS_FROM} AZN</span></b><small>a person</small></a></li>` +
      out.slice(end);
    out = withHead(out, '<style>.three:has(>li:nth-child(4)){grid-template-columns:repeat(4,1fr)}</style>');
  }
  // Baku: the city map (ADR 0029), as a second line under the services
  const hint = out.indexOf('<p class="hint">');
  if (hint !== -1 && out.includes('<a href="#plan">Plan my trip</a>')) {
    const end = out.indexOf('</p>', hint) + 4;
    out =
      out.slice(0, end) +
      '<p class="hint"><svg class="fv-icon " viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21 C12 21 19 15 19 10 A7 7 0 0 0 5 10 C5 15 12 21 12 21 Z"/><path class="b" d="M12 7.5 A2.5 2.5 0 1 0 12 12.5 A2.5 2.5 0 1 0 12 7.5"/></svg><span>Walking around the Old City? See sights, food and metro on one map, with the way to each place. <a href="/baku/map">Open the Baku map</a></span></p>' +
      out.slice(end);
  }
  // Home and Baku: Tours as a fourth choice in the search bar (Del 2027-01-01: "the bar has no tours"). No JavaScript needed:
  // the form sends tour, day and people to /baku/tours, which opens that tour; /live/tourbar.js adds the small touches.
  const tab = '<button type="button" role="tab" data-t="ticket" aria-selected="false">Tickets</button>';
  const tf = out.indexOf('<form class="form" data-f="ticket"');
  if (out.includes(tab) && tf !== -1) {
    out = out.replace(tab, tab + '<button type="button" role="tab" data-t="tour" aria-selected="false" tabindex="-1">Tours</button>');
    const end = out.indexOf('</form>', out.indexOf('<form class="form" data-f="ticket"')) + 7;
    out = out.slice(0, end) + TOUR_FORM + out.slice(end);
    out = withHead(
      out,
      '<style>.form .f select{display:block;width:100%;height:25px;margin:0;padding:0;border:0;outline:0;background:none;color:inherit;font:inherit;text-overflow:ellipsis;appearance:none;-webkit-appearance:none;cursor:pointer}' +
        '@media(min-width:1100px){#panel{max-width:1090px}.form .f select{height:20px}}@media(max-width:759px){.form .f select{height:22px}}</style><script src="/live/tourbar.js" defer></script>',
    );
  }
  // Home: a fourth way to start, beside transfers, hotels and tickets
  const ticket = out.indexOf('<button class="lnk" type="button" data-svc="ticket">');
  if (ticket !== -1) {
    const end = out.indexOf('</button>', ticket) + 9;
    out =
      out.slice(0, end) +
      '<a class="lnk" href="/baku/tours" style="text-decoration:none"><svg class="fv-icon " viewBox="0 0 24 24" aria-hidden="true"><path d="M3 19 L9 9 L13 15 L16 11 L21 19 Z"/><path class="b" d="M16 5.5 A1.5 1.5 0 1 0 16 8.5 A1.5 1.5 0 1 0 16 5.5"/></svg>Tours</a>' +
      out.slice(end);
    // Four ways to start fit one line on a phone only as words: the small pictures stay on wider screens.
    out = withHead(out, '<style>@media (max-width:479px){.starts .lnk .fv-icon{display:none}.starts .lnk{padding:0 8px}}</style>');
  }
  // Community (ADR 0041): after the planner in the top menu and the phone menu, in the order the approved community design uses.
  if (!out.includes('href="/community"') && !out.includes('href="#community" data-nav')) {
    out = out
      .replaceAll('<li><a href="/plan">Trip planner</a></li>', `<li><a href="/plan">Trip planner</a></li><li><a href="/community">${SOCIAL}</a></li>`)
      .replace(/(?<!<li>)<a href="\/plan">Trip planner<\/a>/g, `<a href="/plan">Trip planner</a><a href="/community">${SOCIAL}</a>`)
      // The planner's own page
      .replaceAll('<li><a href="#start" aria-current="page">Trip planner</a></li>', `<li><a href="#start" aria-current="page">Trip planner</a></li><li><a href="/community">${SOCIAL}</a></li>`)
      .replace(/(?<!<li>)<a href="#start" aria-current="page">Trip planner<\/a>/g, `<a href="#start" aria-current="page">Trip planner</a><a href="/community">${SOCIAL}</a>`);
  }
  // The phone's bottom bar: Lobby between Chista and My trips on every traveller page, as in the approved Lobby look
  // (Del 2027-01-01). Work panels (partner, admin) have no traveller bar, so nothing changes there.
  out = out.replace(/(<nav class="[^"]*fv-tabbar[^"]*"[^>]*>)([^]*?)(<\/nav>)/g, (m, open: string, inner: string, close: string) => {
    const trips = /<a href="(?:\/account)?#trips"[^>]*>/.exec(inner)?.[0];
    if (inner.includes('>Lobby<') || !trips) return m;
    const lobby = `<a href="/community"><svg class="fv-icon " viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5 A3.5 3.5 0 1 1 9 12 A3.5 3.5 0 1 1 9 5 Z M2.5 20 C2.5 16 5.5 14.5 9 14.5 C12.5 14.5 15.5 16 15.5 20"/><path class="b" d="M15.5 5.4 A3.3 3.3 0 0 1 15.5 11.6 M18 14.9 C20.2 15.6 21.5 17.3 21.5 20"/></svg>${SOCIAL}</a>`;
    return open + inner.replace(trips, lobby + trips) + close;
  });
  return out;
}

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const TOUR_FORM =
  '<form class="form" data-f="tour" novalidate method="get" action="/baku/tours" toolname="search_baku_tours" tooldescription="Open guided tours from Baku with the price per person in AZN. Nothing is booked or paid." hidden>' +
  `<label class="f w"><small>Tour</small><select name="tour" aria-label="Tour"><option value="">All tours from Baku</option>${TOURS.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join('')}</select></label>` +
  '<label class="f"><small>Day</small><span>Any day</span><input class="when" name="day" type="date" aria-label="Day"></label>' +
  `<label class="f"><small>People</small><select name="people" aria-label="People">${Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}"${i === 1 ? ' selected' : ''}>${i + 1} ${i ? 'people' : 'person'}</option>`).join('')}</select></label>` +
  '<div class="w"><button class="btn" type="submit">See tours</button></div></form>';

/**
 * /baku/tours?tour=&day=&people= (the search bar's Tours form) opens that tour's page, as the tour pages' own address does:
 * #tour-ID--group|private--DAY--Na0k, or the start page when no tour is chosen. Runs before the page's own script.
 */
export const TOUR_QUERY = `<script>(()=>{const q=new URLSearchParams(location.search);if(location.hash||!q.has('tour'))return;const M=${JSON.stringify(
  Object.fromEntries(TOURS.map((t) => [t.id, t.group ? 'group' : 'private'])),
)},t=q.get('tour')||'',d=/^\\d{4}-\\d\\d-\\d\\d$/.test(q.get('day')||'')?q.get('day'):'',n=Math.min(12,Math.max(1,parseInt(q.get('people'),10)||2));history.replaceState(null,'',location.pathname+'#'+(Object.hasOwn(M,t)?'tour-'+t+'--'+M[t]+'--'+d+'--'+n+'a0k':'start'))})()</script>`;

export function readContent(file: string): string {
  return fs.readFileSync(path.join(process.cwd(), 'content', file), 'utf8');
}

export function htmlResponse(body: string): Response {
  return new Response(body, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

export function markdownResponse(body: string): Response {
  return new Response(body, {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8', Vary: 'Accept' },
  });
}

/** Adds tags to the end of <head>: the canonical address and, where a design has none, structured data. */
export function withHead(html: string, tags: string): string {
  const at = html.indexOf('</head>');
  if (at === -1) throw new Error('Design has no </head>');
  return html.slice(0, at) + tags + html.slice(at);
}

/**
 * Phones keep the moving city light: the scroll depth, pointer depth and lamp flicker each made the seven
 * 1920 px wide scene layers into separate GPU surfaces (about 1 GB at 3x), and iPhone Safari closed the page while
 * scrolling. On small or touch screens the layers stay flat; the plane, the light of the hour and the booking box still move; the flickering night lights stay off, as with reduced motion.
 */
export const LIGHT_SCENE_ON_PHONES =
  '<style>@media (max-width:759px),(pointer:coarse){#scene>.pl{animation:none!important;will-change:auto!important;transform:none!important}#scene .lamp.show{animation:none!important}#plane{will-change:auto!important}}</style>';

/** For the .md twins of Home and Baku: what the menu now links to, so agents see what people see (tours, the planner). */
/** Tours, the trip planner and the map under a city's text twin (the city page was designed before them). */
export function toursAndPlannerMarkdown(city: City): string {
  const id = city.id;
  const list = TOURS.filter((t) => tourCity(t) === id)
    .map(
      (t) =>
        `- [${t.name}](/${id}/tours#tour-${t.id}--private): ${t.days === 1 ? 'a day' : `${t.days} days`}${t.group ? `, from ${t.group.price} ${currencyOf(city)} a person in a small group` : ', private car with a guide only'}.`,
    )
    .join('\n');
  const tours = offers(city, 'tours') && list
    ? `\n\n## Tours from ${city.name}, with a guide\n\nSample prices. A seat in a small group is paid at once; a private car with a guide brings offers from tour companies. Details and the API: [/${id}/tours.md](/${id}/tours.md).\n\n${list}`
    : '';
  const map = offers(city, 'map')
    ? `\n\n## ${city.name} on one map\n\nSights, food, metro and essentials in central ${city.name}, with hours, prices and the walking way to each place: [/${id}/map](/${id}/map), as text in [/${id}/map.md](/${id}/map.md).`
    : '';
  return `${tours}\n\n## Trip planner\n\nPlan days across ${countryOf(city).name} and ask drivers and ${city.name} hotels for the whole trip at once: [/plan](/plan), described in [/plan.md](/plan.md).${map}\n`;
}
