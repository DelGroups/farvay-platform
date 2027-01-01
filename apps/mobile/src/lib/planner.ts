/** The trip planner in the app (ADR 0026 on the site): stops with nights become rides and hotel stays. Pure, no React. */

/** Days as "2027-01-15" strings, counted in whole days (kept here so the plain Node tests need no other file). */
function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Towns of the planner. The site serves them at GET /api/v1/trips/places; this copy is used only until that answers. */
export const PLANNER_PLACES: { id: string; name: string }[] = [
  { id: 'baku', name: 'Baku' },
  { id: 'shamakhi', name: 'Shamakhi' },
  { id: 'lahij', name: 'Lahij' },
  { id: 'gabala', name: 'Gabala' },
  { id: 'sheki', name: 'Sheki' },
  { id: 'ganja', name: 'Ganja' },
  { id: 'quba', name: 'Quba' },
  { id: 'lankaran', name: 'Lankaran' },
];
export const placeName = (id: string) => (id === 'gyd' ? 'Baku airport' : (PLANNER_PLACES.find((p) => p.id === id)?.name ?? id));

/** `rideAt`: when the car leaves for this stop (from the stop before). */
export type Stop = { town: string; nights: number; hotel: boolean; level: 'low' | 'mid' | 'top'; rideAt?: string };
export type PlanForm = {
  start: string;
  adults: number;
  children: number;
  /** One age per child, for the hotels. */
  childAges: number[];
  rooms: number;
  stops: Stop[];
  arrive: boolean;
  arriveAt: string;
  leave: boolean;
  leaveAt: string;
  car: 'sedan' | 'suv' | 'van';
  level: 'economy' | 'comfort' | 'premium';
  luggage: { cabin: number; medium: number; large: number; xl: number };
};

/** The body for POST /api/v1/trips: a ride into each stop (from the airport or the stop before), a stay per stop. */
export function tripBody(f: PlanForm) {
  const rides: { from: string; to: string; day: string; at: string }[] = [];
  const stays: { town: string; checkIn: string; checkOut: string; level: Stop['level']; rooms: number }[] = [];
  let day = f.start;
  f.stops.forEach((s, i) => {
    const from = i === 0 ? (f.arrive ? 'gyd' : null) : f.stops[i - 1]!.town;
    if (from && from !== s.town) rides.push({ from, to: s.town, day, at: i === 0 ? f.arriveAt : (s.rideAt ?? '10:00') });
    const out = addDays(day, s.nights);
    if (s.hotel) stays.push({ town: s.town, checkIn: day, checkOut: out, level: s.level, rooms: f.rooms });
    day = out;
  });
  const last = f.stops[f.stops.length - 1];
  if (f.leave && last) rides.push({ from: last.town, to: 'gyd', day, at: f.leaveAt });
  const anyRide = rides.length > 0;
  return {
    adults: f.adults,
    children: f.children,
    ...(f.children ? { childAges: f.childAges.slice(0, f.children) } : {}),
    car: f.car,
    level: f.level,
    ...(anyRide ? { luggage: { ...f.luggage, special: [] } } : {}),
    rides,
    stays,
  };
}

/** The last day of the plan (the day you leave the last stop). */
export const planEnd = (f: PlanForm) => addDays(f.start, f.stops.reduce((n, s) => n + s.nights, 0));

export type Places = {
  places: { id: string; name: string; kind: 'town' | 'airport' }[];
  roads: { from: string; to: string; km: number; minutes: number }[];
  hotelLevels: { id: 'low' | 'mid' | 'top'; name: string; words: string; stars: number[] }[];
};
/** A road read in either direction. */
export const roadOf = (p: Places | null, a: string, b: string) => p?.roads.find((r) => (r.from === a && r.to === b) || (r.from === b && r.to === a)) ?? null;
/** "3 h 20 min", "50 min". */
export const driveWords = (min: number) => (min >= 60 ? `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}` : `${min} min`);

/** Rooms we suggest first: two people to a room. The traveller can change it. */
export const suggestRooms = (adults: number) => Math.min(4, Math.max(1, Math.ceil(adults / 2)));
export const RIDE_TIMES = ['07:00', '10:00', '13:00', '16:00', '19:00'] as const;

/** A shared plan's route ("baku2-sheki1", as Lobby posts carry it) as planner stops; unknown towns are left out. */
export function stopsFromRoute(route: string): Stop[] {
  const ids = new Set(PLANNER_PLACES.map((p) => p.id));
  return route
    .toLowerCase()
    .split('-')
    .map((part) => /^([a-z]+)(\d*)$/.exec(part.trim()))
    .filter((m): m is RegExpExecArray => Boolean(m && ids.has(m[1]!)))
    .map((m) => ({ town: m[1]!, nights: Math.min(9, Math.max(1, Number(m[2] || 1))), hotel: true, level: 'mid' as const }));
}
