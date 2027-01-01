/** Private tours: a request to tour companies, their offers, and choosing one (site API, ADR 0030). No React here. */

export type TourOffer = {
  id: string;
  company: { id: string; name: string; rating: number | null; tours: number; reviews?: number; sample: boolean };
  price: number;
  includes: { tickets?: boolean; lunch?: boolean; carYear?: number; langs?: string[]; note?: string | null } | null;
  status: 'open' | 'ended' | 'taken' | string;
  validUntil: string;
};
export type TourBooking = {
  id: string;
  ref: string;
  status: 'asking' | 'awaiting_payment' | 'paid' | 'cancelled' | 'expired' | string;
  tour: { id: string; name: string; days: number };
  mode: 'private' | 'group';
  day: string;
  start: string;
  adults: number;
  children: number;
  car: 'suv' | 'van' | null;
  lang: string;
  meet: string | null;
  total: number | null;
  offersUntil: string | null;
  offers: TourOffer[];
};
export const tourBookingPath = (id: string) => `/api/v1/tours/bookings/${encodeURIComponent(id)}`;
/** Offers a traveller can still choose, lowest price first. */
export const openTourOffers = (b: TourBooking | null) => (b?.status === 'asking' ? (b.offers ?? []).filter((o) => o.status === 'open') : []).sort((x, y) => x.price - y.price);
/** Review count: `reviews` once the site adds it, `tours` until then. */
export const reviewCount = (o: TourOffer) => o.company.reviews ?? o.company.tours ?? 0;
/** "Entry tickets, lunch" or "Car and guide only". */
export function includedWords(o: TourOffer): string {
  const i = o.includes ?? {};
  const parts = [i.tickets ? 'entry tickets' : null, i.lunch ? 'lunch' : null].filter(Boolean) as string[];
  return parts.length ? `Car, guide, ${parts.join(', ')}` : 'Car and guide only';
}
