/** Public address of the site. Set SITE_URL on Vercel or the server; falls back to the planned domain. */
export const SITE_URL = (process.env.SITE_URL ?? 'https://farvay.com').replace(/\/$/, '');

/** Every public page, its plain-text twin, and what it is about. One list for sitemap, llms.txt and markdown. */
export const PAGES = [
  {
    path: '/',
    markdown: '/index.md',
    title: 'Farvay: transfers, hotels and tickets in Baku',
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
    path: '/account',
    markdown: '/account.md',
    title: 'Help, sign in and your trips',
    summary: 'Answers about cancelling, changing and paying, how to reach a person, and signing in to see your trips.',
  },
] as const;
