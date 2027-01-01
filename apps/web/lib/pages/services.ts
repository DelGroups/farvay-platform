import { DEFAULT_CITY, liveCities, pagesOf, type City, type ServiceId } from '@/lib/destinations';
import { eventById } from '@/lib/events';
import { cityContent, renderCityPage, renderCityText } from '@/lib/city-page';
import {
  finishDesign,
  hasCityDesign,
  htmlResponse,
  LIGHT_SCENE_ON_PHONES,
  markdownResponse,
  rawDesign,
  readCityDesign,
  TOUR_QUERY,
  toursAndPlannerMarkdown,
  withHead,
  type DesignName,
} from '@/lib/design';
import { RENT_SOON } from '@/lib/rent-soon';
import { SITE_URL } from '@/lib/site';
import { mapPage, mapText } from './map';

/**
 * Every city page and service page, one definition for all cities (ADR 0053): /{city}, /{city}.md, /{city}/{service},
 * /{city}/{service}.md. A city has a service page when the registry lists the service for it and the page has that
 * city's content (its design in designs/<city>/, or the launch city's files in designs/). Addresses never name a city
 * in the code.
 */

type ServicePage = {
  /** Whether this city has the page's content. */
  has: (city: City) => boolean;
  html: (city: City) => Response;
  md: (city: City) => Response;
  /** Plain links below the page (/{city}/{service}/{item}): a redirect to the item's step, or null when unknown. */
  item?: (city: City, item: string) => string | null;
};

const head = (city: City, service: string, extra = '') => `<link rel="canonical" href="${SITE_URL}/${city.id}/${service}">${extra}`;
const live = (name: string) => `<script src="/live/me.js"></script><script src="/live/${name}.js" defer></script>`;
const design = (name: DesignName) => (city: City) => hasCityDesign(city.id, name) && hasCityDesign(city.id, name, 'md');
const text = (name: DesignName) => (city: City) => markdownResponse(readCityDesign(city.id, name, 'md'));

function put(html: string, anchor: string, withNote: string): string {
  if (!html.includes(anchor)) throw new Error(`Design has no ${anchor}`);
  return html.replace(anchor, withNote);
}

export const SERVICE_PAGES: Record<ServiceId, ServicePage> = {
  // The approved page as it is, plus one script that connects its booking steps to the API (ADR 0006).
  transfers: {
    has: design('transfers'),
    html: (c) => htmlResponse(withHead(readCityDesign(c.id, 'transfers'), head(c, 'transfers', live('transfers')))),
    md: text('transfers'),
  },
  hotels: {
    has: design('hotels'),
    html: (c) => htmlResponse(withHead(readCityDesign(c.id, 'hotels'), head(c, 'hotels', live('hotels')))),
    md: text('hotels'),
  },
  // Plus one plain link to the concerts and theatre page under the intro (ADR 0036), not in the top menu.
  tickets: {
    has: design('tickets'),
    html: (c) => {
      const say = 'show the code on your phone at the gate.</p>';
      const html = readCityDesign(c.id, 'tickets').replace(
        say,
        `show the code on your phone at the gate. <a class="fv-link" href="/${c.id}/events">Concerts and theatre</a> have their own page, with dates and seats.</p>`,
      );
      return htmlResponse(withHead(html, head(c, 'tickets', live('tickets'))));
    },
    md: (c) =>
      markdownResponse(
        readCityDesign(c.id, 'tickets', 'md') +
          `\nConcerts, theatre and shows for children, with dates and seats: [/${c.id}/events](/${c.id}/events) ([plain text](/${c.id}/events.md)).\n`,
      ),
    // Known places come from the ticket page's own plain-text twin, so the list never goes out of date.
    item: (c, place) => {
      const known = new Set([...readCityDesign(c.id, 'tickets', 'md').matchAll(/#ticket-([a-z0-9-]+)/g)].map((m) => m[1]));
      return known.has(place) ? `/${c.id}/tickets#ticket-${place}` : null;
    },
  },
  events: {
    has: design('events'),
    html: (c) => {
      const html = readCityDesign(c.id, 'events').replaceAll('href="https://ride2room.com/trip-planner"', 'href="/plan"');
      return htmlResponse(withHead(html, head(c, 'events', live('events'))));
    },
    md: text('events'),
    item: (c, event) => (eventById(event) ? `/${c.id}/events#event-${event}` : null),
  },
  tours: {
    has: design('tours'),
    html: (c) => htmlResponse(withHead(readCityDesign(c.id, 'tours'), head(c, 'tours', `${TOUR_QUERY}${live('tours')}`))),
    md: text('tours'),
  },
  // The map's places and walks are the launch city's so far (lib/baku-map).
  map: {
    has: (c) => c.id === DEFAULT_CITY,
    html: mapPage,
    md: mapText,
  },
  // Until the rental API is connected, the page runs on its own sample companies and nothing is booked: it says so on the
  // first page, beside the offers and at the payment step, and stays out of search (issue 119).
  rent: {
    has: design('rent'),
    html: (c) => {
      const note = (cls = '') => `<p class="wholeR soonR${cls}" role="note">${RENT_SOON}</p>`;
      let html = readCityDesign(c.id, 'rent');
      html = put(html, '<div class="page one infoR">', `<div class="page one infoR">${note(' firstR')}`);
      html = put(html, '<p class="wholeR">', `${note()}<p class="wholeR">`);
      html = put(html, '<div class="page one bankR">', `<div class="page one bankR">${note(' firstR')}`);
      return htmlResponse(
        withHead(
          html,
          head(c, 'rent', '<meta name="robots" content="noindex"><style>.pagesR{display:none!important}.soonR{margin:0 0 12px;background:var(--gold-soft);color:var(--ink)}.soonR.firstR{margin:0 0 28px}</style>'),
        ),
      );
    },
    // Agents read this twin first: it opens with the same "not open yet" note as the page and stays out of search.
    md: (c) => {
      const md = readCityDesign(c.id, 'rent', 'md');
      const title = md.indexOf('\n');
      if (!md.startsWith('# ') || title === -1) throw new Error('Rent text twin has no title line');
      const res = markdownResponse(`${md.slice(0, title)}\n\n> **Not open yet.** ${RENT_SOON}\n${md.slice(title)}`);
      res.headers.set('X-Robots-Tag', 'noindex');
      return res;
    },
  },
};

/** The city's own page: one template for every city, filled with the city's content (ADR 0053 step 5, lib/city-page). */
export const CITY_PAGE = {
  has: (c: City) => !!cityContent(c),
  html: (c: City) =>
    htmlResponse(
      withHead(
        finishDesign(renderCityPage(rawDesign('baku'), c, cityContent(c)!)),
        `<link rel="canonical" href="${SITE_URL}/${c.id}"><script src="/live/me.js"></script>${LIGHT_SCENE_ON_PHONES}`,
      ),
    ),
  md: (c: City) => markdownResponse(finishDesign(renderCityText(c, cityContent(c)!), 'md').trimEnd() + toursAndPlannerMarkdown(c)),
};

/** The live city if the address names one with its own page, else undefined. `slug` may end in .md (the text twin). */
export function cityFromSlug(slug: string): { city: City; md: boolean } | undefined {
  const md = slug.endsWith('.md');
  const id = md ? slug.slice(0, -3) : slug;
  const city = liveCities().find((c) => c.id === id);
  return city && CITY_PAGE.has(city) ? { city, md } : undefined;
}

/** The service page for this city if the city has it, else undefined. */
export function serviceFromSlug(city: City, slug: string): { service: ServiceId; page: ServicePage; md: boolean } | undefined {
  const md = slug.endsWith('.md');
  const id = (md ? slug.slice(0, -3) : slug) as ServiceId;
  if (!pagesOf(city).includes(id)) return undefined;
  const page = SERVICE_PAGES[id];
  return page?.has(city) ? { service: id, page, md } : undefined;
}

/** Every (city, service) page that exists, for static building and the tests. */
export function cityServicePages(): { city: City; service: ServiceId }[] {
  return liveCities().flatMap((city) => pagesOf(city).filter((s) => SERVICE_PAGES[s]?.has(city)).map((service) => ({ city, service })));
}
