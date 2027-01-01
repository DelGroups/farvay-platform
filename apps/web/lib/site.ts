import { liveCities, type City, type ServiceId } from './destinations';

/**
 * Public address of the site, set in one place. Set SITE_URL (and MAIL_DOMAIN) on Vercel or the server once Ride2Room
 * owns a domain. Until then: the Vercel production address, or localhost. Never an address Ride2Room does not own:
 * farvay.com belongs to someone else, so links and mail to it would reach a stranger.
 */
export const SITE_URL = (
  // An empty value (for example a Docker build arg left out) counts as not set.
  (process.env.SITE_URL?.trim() || undefined) ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:3000')
).replace(/\/$/, '');

/** Ride2Room's own email domain (for example farvay.app), once bought and verified with the email service. Empty until then. */
export const MAIL_DOMAIN = (process.env.MAIL_DOMAIN ?? '').trim().toLowerCase();

/** Help page that stands in for a contact email while Ride2Room has no email domain of its own. */
export const HELP_URL = `${SITE_URL}/account#help`;

/**
 * Approved designs name the planned address farvay.com. Serve them with Ride2Room's real address instead:
 * page links point to SITE_URL; contact emails use MAIL_DOMAIN, or point to the help page while there is none.
 */
export function withOwnAddress(text: string): string {
  let out = text.replace(/https:\/\/(www\.)?farvay\.com/g, SITE_URL);
  if (MAIL_DOMAIN) return out.replace(/\b([a-z0-9._-]+)@farvay\.com\b/gi, `$1@${MAIL_DOMAIN}`);
  out = out.replace(/"email":"[^"]*@farvay\.com",?/g, '');
  out = out.replace(/<a([^>]*?)href="mailto:[^"]*@farvay\.com"([^>]*)>[^<]*<\/a>/g, `<a$1href="${HELP_URL}"$2>our help page</a>`);
  out = out.replace(/\b[a-z0-9._-]+@farvay\.com\b/gi, HELP_URL);
  return out;
}

type Page = { path: string; markdown: string; title: string; summary: string };

/** What each service page is called in a city, for the sitemap, llms.txt and the markdown switch (ADR 0053). */
const SERVICE_TEXT: Partial<Record<ServiceId, (c: City) => Omit<Page, 'path' | 'markdown'>>> = {
  transfers: (c) => ({
    title: `Private transfers in ${c.name}`,
    summary: c.airports[0]
      ? `Fixed prices from ${c.name} airport (${c.airports[0].code}) to the city, or ask local drivers for offers.`
      : `Fixed prices across ${c.name}, or ask local drivers for offers.`,
  }),
  hotels: (c) => ({ title: `Hotels in ${c.name}`, summary: 'Book a room at the shown price, or ask hotels for a better price.' }),
  tickets: (c) => ({ title: `Tickets in ${c.name}`, summary: `Tickets for sights, museums and events in ${c.name} at a fixed price.` }),
  tours: (c) => ({
    title: `Tours from ${c.name} with a guide`,
    summary: `Day tours and two-day tours from ${c.name}: a private car with a guide, or a seat in a small group.`,
  }),
  events: (c) => ({
    title: `Concerts, theatre and shows for children in ${c.name}`,
    summary: 'Events by day: choose the date and your seats on the plan of the hall, pay once, one ticket per seat. Sample programme.',
  }),
  map: (c) => ({
    title: `${c.name} on one map`,
    summary: `Sights, food, metro and essentials in central ${c.name}, with opening hours, prices and the walking way to each place.`,
  }),
};
const ORDER: ServiceId[] = ['transfers', 'hotels', 'tickets', 'tours', 'events', 'map'];

function cityPages(c: City): Page[] {
  const city: Page = {
    path: `/${c.id}`,
    markdown: `/${c.id}.md`,
    title: `${c.name}: transfers, hotels and tickets`,
    summary: `Fixed prices for transfers, tickets and hotels in ${c.name}, the weather by month, and questions answered.`,
  };
  const services = ORDER.filter((s) => c.services.includes(s) && SERVICE_TEXT[s]).map((s) => ({
    path: `/${c.id}/${s}`,
    markdown: `/${c.id}/${s}.md`,
    ...SERVICE_TEXT[s]!(c),
  }));
  return [city, ...services];
}

/**
 * Every public page, its plain-text twin, and what it is about. One list for sitemap, llms.txt and markdown. City pages
 * come from the destinations registry; a service marked soon has a page but is left out here (not in search yet).
 */
export const PAGES: readonly Page[] = [
  {
    path: '/',
    markdown: '/index.md',
    title: 'Ride2Room: transfers, hotels and tickets in Baku',
    summary: 'Start here: say what you need or pick a service in Baku.',
  },
  ...liveCities().flatMap(cityPages),
  {
    path: '/plan',
    markdown: '/plan.md',
    title: 'Trip planner for Azerbaijan',
    summary: 'Plan a trip across Azerbaijan with real roads, nights and costs, then ask drivers and hotels for offers for all of it.',
  },
  {
    path: '/community',
    markdown: '/community.md',
    title: 'Lobby: travellers in Azerbaijan (the social part)',
    summary: 'Photos, trip plans and tips from travellers; make the same trip as a post in one tap. Read without an account.',
  },
  {
    path: '/account',
    markdown: '/account.md',
    title: 'Help, sign in and your trips',
    summary: 'Answers about cancelling, changing and paying, how to reach a person, and signing in to see your trips.',
  },
];
