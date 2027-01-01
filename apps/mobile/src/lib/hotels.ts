/** Hotel stays and "let hotels offer" requests (Del, 2027-01-01): types and small pure helpers, no React. */

export type Stay = { checkIn: string; checkOut: string; adults: number };

/** Facility names as the site shows them (ids as in GET /api/v1/hotels/{id}). */
export const FACILITIES: Record<string, string> = {
  wifi: 'Free Wi-Fi',
  rest: 'Restaurant',
  park: 'Parking',
  pool: 'Pool',
  spa: 'Spa',
  gym: 'Gym',
  desk: 'Reception day and night',
  lift: 'Lift',
  family: 'Family rooms',
  pet: 'Pets welcome',
  step: 'Step-free access',
  bar: 'Bar',
  laundry: 'Laundry',
  shuttle: 'Airport car',
};
export const facilityName = (id: string) => FACILITIES[id] ?? id;

/** What the traveller wants beyond dates and guests. Every wish is optional (ADR 0033). */
export type Wants = {
  stars?: (3 | 4 | 5)[];
  minRoomM2?: number;
  beds?: 'big' | 'twin';
  breakfast?: boolean;
  freeCancellation?: boolean;
  seaView?: boolean;
  facilities?: string[];
  areas?: string[];
};

/** Drops empty wishes, so "nothing asked" is sent as no wishes at all. */
export function cleanWants(w: Wants): Wants | undefined {
  const out: Wants = {};
  if (w.stars?.length) out.stars = w.stars;
  if (w.minRoomM2) out.minRoomM2 = w.minRoomM2;
  if (w.beds) out.beds = w.beds;
  if (w.breakfast) out.breakfast = true;
  if (w.freeCancellation) out.freeCancellation = true;
  if (w.seaView) out.seaView = true;
  if (w.facilities?.length) out.facilities = w.facilities;
  if (w.areas?.length) out.areas = w.areas;
  return Object.keys(out).length ? out : undefined;
}

/** "4 stars or more" is sent as [4, 5]. */
export const starsFrom = (min: 3 | 4 | 5 | null): Wants['stars'] => (min ? ([3, 4, 5] as const).filter((x) => x >= min) : undefined);

export type PriceAnswer = {
  id: string;
  hotel: { id: string; name?: string };
  room: string;
  rate: 'low' | 'flex';
  was: number;
  status: 'waiting' | 'no_lower_price' | 'open' | 'taken' | 'expired';
  total: number | null;
  expiresAt: string | null;
};
export type PriceRequest = {
  id: string;
  stay: Stay & { childAges: number[]; rooms: number };
  wishes: string[];
  stillWaiting: number;
  answers: PriceAnswer[];
};
export const priceRequestPath = (id: string) => `/api/v1/hotels/price-requests/${encodeURIComponent(id)}`;
/** Prices a traveller can still take, lowest first. */
export const openAnswers = (r: PriceRequest | null) => (r?.answers ?? []).filter((a) => a.status === 'open' && a.total !== null).sort((a, b) => a.total! - b.total!);

export type Rate = { room: string; rate: 'low' | 'flex'; breakfast: boolean; freeCancellationUntil: string | null; payAtHotel: boolean; perNight: number; total: number; currency: string };
export type Room = { id: string; name: string; people: number; sizeM2: number; beds: string; fits: boolean; rates: Rate[] };
export type HotelDetail = {
  id: string;
  name: string;
  area: { name: string };
  stars: number;
  score: number;
  reviews: number;
  sample: boolean;
  facilities: string[];
  rooms: Room[];
  rules: { checkIn: string; checkOut: string; damageDeposit: string | null };
  stay: Stay & { nights: number };
};
export const hotelPath = (id: string, s?: Partial<Stay>) => {
  const q = new URLSearchParams(Object.entries(s ?? {}).filter((e) => e[1] !== undefined && e[1] !== '').map(([k, v]) => [k, String(v)])).toString();
  return `/api/v1/hotels/${encodeURIComponent(id)}${q ? `?${q}` : ''}`;
};

/** Days as "2027-01-15" strings, counted in whole days (no time zone drift). */
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function nightsBetween(a: string, b: string): number {
  return Math.round((new Date(`${b}T00:00:00Z`).getTime() - new Date(`${a}T00:00:00Z`).getTime()) / 86_400_000);
}
