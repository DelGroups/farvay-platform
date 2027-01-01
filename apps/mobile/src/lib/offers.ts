import { router } from 'expo-router';
import { api } from './api';
import type { Booking, CarClass, Offer, TransferRequest } from './types';

export type OffersAnswer = { request: TransferRequest; offers: Offer[]; stillComing: boolean };
export type PublicReviews = { rating: number | null; reviews: number; list: { stars: number; text: string; answer: string | null; by: string; waitingForCheck: boolean }[] };

export const offersPath = (requestId: string) => `/api/v1/transfers/requests/${encodeURIComponent(requestId)}/offers`;
export const liveOffers = (a: OffersAnswer | null) => (a?.offers ?? []).filter((o) => o.status === 'active').sort((x, y) => x.total - y.total);
export const carName = (o: Offer) => [o.car.model, o.car.year].filter(Boolean).join(' ') || 'Car named after booking';
export const classOf = (classes: CarClass[] | undefined, r: TransferRequest | undefined) => classes?.find((c) => r && c.car === r.car && c.level === r.level);

/** Holds the offer's price for the traveller, then goes to check and pay. Nothing is paid here. */
export async function holdOffer(offerId: string): Promise<void> {
  const h = await api<{ booking: Booking }>(`/api/v1/transfers/offers/${encodeURIComponent(offerId)}/hold`, { method: 'POST', body: {} });
  router.replace(`/checkout/${h.booking.id}`);
}
