/**
 * Countries and cities, as the site publishes them (GET /api/v1/destinations, ADR 0053). The app never knows a city by
 * name in its code: names, the map centre, airports, currency and time zone come from this list.
 * FALLBACK is only what the app shows before the first read (or with no internet on the first start).
 */
export type Airport = { code: string; name: string; lat: number; lng: number };
export type City = {
  id: string;
  name: string;
  country: string;
  zone: string;
  currency: string;
  centre: { lat: number; lng: number };
  airports: Airport[];
  services: { id: string; url: string }[];
  url: string;
};
export type Destinations = { countries: { id: string; name: string; currency: string; callingCode: string }[]; cities: City[] };

/** The launch city as the site lists it today; replaced by the live list as soon as it is read. */
export const FALLBACK: City = {
  id: 'baku',
  name: 'Baku',
  country: 'az',
  zone: 'Asia/Baku',
  currency: 'AZN',
  centre: { lat: 40.3685, lng: 49.8385 },
  airports: [{ code: 'GYD', name: 'Heydar Aliyev International Airport', lat: 40.4675, lng: 50.0467 }],
  services: [],
  url: 'https://ride2room.com/baku',
};

/** The city the traveller chose, if it is still listed; else the first listed city; else the fallback. */
export function pickCity(cities: City[] | null | undefined, chosen: string | null | undefined): City {
  const list = cities?.length ? cities : [FALLBACK];
  return list.find((c) => c.id === chosen) ?? list[0]!;
}

/** Before the first read the fallback shows every service; a listed city shows only its own. */
export const offers = (c: City, service: string) => c === FALLBACK || c.services.some((s) => s.id === service);
