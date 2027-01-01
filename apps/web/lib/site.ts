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

/** Every public page, its plain-text twin, and what it is about. One list for sitemap, llms.txt and markdown. */
export const PAGES = [
  {
    path: '/',
    markdown: '/index.md',
    title: 'Ride2Room: transfers, hotels and tickets in Baku',
    summary: 'Start here: say what you need or pick a service in Baku.',
  },
  {
    path: '/baku',
    markdown: '/baku.md',
    title: 'Baku: transfers, hotels and tickets',
    summary: 'Fixed prices for transfers, tickets and hotels in Baku, the weather by month, and questions answered.',
  },
  {
    path: '/baku/transfers',
    markdown: '/baku/transfers.md',
    title: 'Private transfers in Baku',
    summary: 'Fixed prices from Baku airport (GYD) to the city, or ask local drivers for offers.',
  },
  {
    path: '/baku/hotels',
    markdown: '/baku/hotels.md',
    title: 'Hotels in Baku',
    summary: 'Book a room at the shown price, or ask hotels for a better price.',
  },
  {
    path: '/baku/tickets',
    markdown: '/baku/tickets.md',
    title: 'Tickets in Baku',
    summary: 'Tickets for sights, museums and events in Baku at a fixed price.',
  },
  {
    path: '/baku/tours',
    markdown: '/baku/tours.md',
    title: 'Tours from Baku with a guide',
    summary: 'Day tours and two-day tours from Baku: a private car with a guide, or a seat in a small group.',
  },
  {
    path: '/baku/events',
    markdown: '/baku/events.md',
    title: 'Concerts, theatre and shows for children in Baku',
    summary: 'Events by day: choose the date and your seats on the plan of the hall, pay once, one ticket per seat. Sample programme.',
  },
  {
    path: '/baku/map',
    markdown: '/baku/map.md',
    title: 'Baku on one map',
    summary: 'Sights, food, metro and essentials in central Baku, with opening hours, prices and the walking way to each place.',
  },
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
] as const;
