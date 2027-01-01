/** Shapes of the public API answers the app reads (apps/web/server/*View functions). Only the fields the app uses. */
export type Me = { id: string; name: string; email: string; guest: boolean };

export type CarClass = { car: 'sedan' | 'suv' | 'van'; level: 'economy' | 'comfort' | 'premium'; name: string; people: number; luggagePoints: number; carYear: string; inside: string; price: number; currency: string };
export type Prices = { luggagePoints: Record<string, number>; prices: CarClass[]; terms: { freeCancellationHoursBefore: number; freeWaitingMinutes: { airport: number; elsewhere: number } } };

export type TransferRequest = { id: string; ref: string; status: string; mode: 'offers' | 'fixed' | 'now'; from: string; to: string | null; pickupAt: string; car: string; level: string; people: number; bags: number; kind: 'transfer' | 'hourly'; hours: number | null; trip: string; offersCloseAt: string; luggage?: { cabin: number; medium: number; large: number; xl: number; special: { kind: string }[] } | null };
export type Offer = { id: string; status: string; company: { id: string; name: string; rating: number | null; reviews: number; sample: boolean }; total: number; currency: string; car: { model: string | null; year: number | null; photos?: { name: string; url: string; width: number; height: number }[] }; freeWaitMinutes: number; payOnSite: boolean; freeCancelUntil: string; expiresAt: string; etaMinutes?: number };
export type Booking = { id: string; ref: string; status: string; total: number; currency: string; holdUntil: string | null; passengerName: string | null };
export type Ride = { step: 'assigned' | 'on_way' | 'arrived' | 'on_board' | 'done'; leg: number; legs: number; driver: string; car: { model: string; plate: string; type: string }; pin: string | null; driverAt: { lat: number; lng: number; at: string; kmAway: number | null } | null };

export type TripItem = { id: string; kind: string; ref: string; title: string; date: string; when: string; status: string; total?: number; currency?: string; tab: string; links: Record<string, string> };
export type Trips = { requests: { id: string; ref: string; title: string; date: string; offersCloseAt: string }[]; upcoming: TripItem[]; past: TripItem[]; [k: string]: unknown };

export type TicketPlace = { id: string; name: string; kind: { id: string; name: string }; where: string; duration: string; types: { id: string; name: string; who: string; price: number }[]; currency: string; cancelRule: string };
export type TicketOrder = { id: string; ref: string; status: string; total: number; currency: string; tickets: { id: string; place: { id: string; name: string }; day: string; time: string | null; people: number; price: number; code: string | null; quantities: Record<string, number>; seat?: { id: string; label: string } | null }[] };

export type Hotel = { id: string; name: string; area: { id: string; name: string }; stars: number; score: number; reviews: number; payAtHotel: string | null; from: { total: number; perNight: number; currency: string }; sample: boolean };
export type Tour = { id: string; name: string; days: number; km: number; start: string; back: string; group: { pricePerAdult: number; maxPeople: number; meet: string } | null; freeCancel: string; currency: string };

export type Reading = { svc?: string; from?: string; to?: string; date?: string; time?: string; people?: number; place?: string };

export type BookingAnswer = { booking: Booking; offer: Offer | null; request: TransferRequest | null; ride: Ride | null };
