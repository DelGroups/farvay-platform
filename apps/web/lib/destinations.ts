/**
 * Every country and city Ride2Room serves, in one place (ADR 0053). Pages, the API, Chista, the partner panel and the
 * apps read a city's name, airports, time zone, currency and services from here, never from a literal in the code.
 *
 * To add a city: add its country (if new) and the city below, set `live: false` until its providers, prices and photos
 * are ready, then switch it on. Nothing else in the code should need to know the city by name.
 */

export type ServiceId = 'transfers' | 'hotels' | 'tickets' | 'events' | 'tours' | 'map' | 'rent';

export type Country = {
  /** ISO 3166-1 alpha-2, lower case: the country's id everywhere. */
  id: string;
  name: string;
  /** ISO 4217: the currency prices are set and paid in. */
  currency: string;
  /** Phone country calling code, for the phone field and SMS. */
  callingCode: string;
};

export type Airport = {
  /** IATA code, e.g. GYD. Also the place id `gyd` in transfer roads. */
  code: string;
  name: string;
  lat: number;
  lng: number;
};

export type City = {
  /** Lower-case slug, the first part of the city's addresses: /{id}/{service}. Never changes once live. */
  id: string;
  country: string;
  name: string;
  /** IANA time zone. Pickups, check-ins, event starts and texts are in this zone. */
  zone: string;
  centre: { lat: number; lng: number };
  airports: Airport[];
  /** Services open in this city; a service not listed has no page and the API refuses it for this city. */
  services: ServiceId[];
  /**
   * Services whose page is up but not open yet: the page says so, stays out of search and the sitemap, and the API still
   * refuses the service here. Moves to `services` when it opens.
   */
  soon?: ServiceId[];
  /** false: prepared but not shown on the site, in the sitemap or in the apps yet. */
  live: boolean;
};

export const COUNTRIES: Country[] = [{ id: 'az', name: 'Azerbaijan', currency: 'AZN', callingCode: '+994' }];

export const CITIES: City[] = [
  {
    id: 'baku',
    country: 'az',
    name: 'Baku',
    zone: 'Asia/Baku',
    centre: { lat: 40.3685, lng: 49.8385 },
    airports: [{ code: 'GYD', name: 'Heydar Aliyev International Airport', lat: 40.4675, lng: 50.0467 }],
    services: ['transfers', 'hotels', 'tickets', 'events', 'tours', 'map'],
    soon: ['rent'],
    live: true,
  },
];

/** The launch city: used where a record made before ADR 0053 carries no city. New code passes the city it works for. */
export const DEFAULT_CITY = 'baku';

export const liveCities = () => CITIES.filter((c) => c.live);

export function findCity(id: string | null | undefined): City | undefined {
  return CITIES.find((c) => c.id === (id ?? '').toLowerCase());
}

/** The city, or the launch city when the id is missing (old records). Throws on an unknown id: a typo must not pass. */
export function cityOf(id?: string | null): City {
  const c = findCity(id ?? DEFAULT_CITY);
  if (!c) throw new Error(`Unknown city: ${id}`);
  return c;
}

export function countryOf(city: City | string): Country {
  const c = typeof city === 'string' ? cityOf(city) : city;
  const country = COUNTRIES.find((k) => k.id === c.country);
  if (!country) throw new Error(`City ${c.id} names unknown country ${c.country}`);
  return country;
}

export const currencyOf = (city?: City | string | null) => countryOf(typeof city === 'object' && city ? city : cityOf(city)).currency;

/** Whether a company working in these cities serves this one (companies made before ADR 0053 work in the launch city). */
export const servesCity = (cities: readonly string[] | null | undefined, city: string) => (cities?.length ? cities : [DEFAULT_CITY]).includes(city);

/** The city a request names, checked: live and offering the service. Left out, the launch city. Null when not served. */
export function servedCity(id: string | null | undefined, service: ServiceId): City | null {
  const c = findCity(id ?? DEFAULT_CITY);
  return c && c.live && c.services.includes(service) ? c : null;
}

/** Services with a page in this city: the open ones, then those marked soon. */
export const pagesOf = (city: City): ServiceId[] => [...city.services, ...(city.soon ?? []).filter((s) => !city.services.includes(s))];

export const offers = (city: City | string, service: ServiceId) => (typeof city === 'string' ? cityOf(city) : city).services.includes(service);

/* ---------- Time in the city ---------- */

const zoneOf = (city?: City | string | null) => (typeof city === 'object' && city ? city : cityOf(city)).zone;

/** The city's UTC offset at that moment as "+04:00" (summer time included, where the city has it). */
export function offsetAt(city: City | string | null | undefined, at: Date): string {
  const name = new Intl.DateTimeFormat('en-US', { timeZone: zoneOf(city), timeZoneName: 'longOffset' })
    .formatToParts(at)
    .find((p) => p.type === 'timeZoneName')?.value;
  const m = /GMT([+-]\d{2}):?(\d{2})?/.exec(name ?? '');
  return m ? `${m[1]}:${m[2] ?? '00'}` : '+00:00';
}

/** A wall-clock time in the city (day "2027-02-06", time "09:30") as an ISO string with the city's offset. */
export function cityIso(city: City | string | null | undefined, day: string, hhmm = '00:00'): string {
  const time = hhmm.length === 5 ? `${hhmm}:00` : hhmm;
  // The offset at noon UTC of that day is right for every hour except the night summer time changes.
  const offset = offsetAt(city, new Date(`${day}T12:00:00Z`));
  return `${day}T${time}${offset}`;
}

/** The same wall-clock time as a Date. */
export const cityMoment = (city: City | string | null | undefined, day: string, hhmm = '00:00') => new Date(cityIso(city, day, hhmm));

/** Today's date in the city, "YYYY-MM-DD". */
export const cityDay = (city: City | string | null | undefined, now = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: zoneOf(city) }).format(now);

/** Formats a moment as the city's clock shows it (English, as the whole site). */
export const inCity = (city: City | string | null | undefined, d: Date, opts: Intl.DateTimeFormatOptions) =>
  d.toLocaleString('en-GB', { ...opts, timeZone: zoneOf(city) });

/** The city's wall clock at that moment: its day "YYYY-MM-DD", "HH:MM" (24 h), the hour and the minute. */
export function cityClock(city: City | string | null | undefined, d: Date) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: zoneOf(city), year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  );
  const hour = Number(p.hour) % 24;
  const minute = Number(p.minute);
  return { day: `${p.year}-${p.month}-${p.day}`, hhmm: `${String(hour).padStart(2, '0')}:${p.minute}`, hour, minute };
}
