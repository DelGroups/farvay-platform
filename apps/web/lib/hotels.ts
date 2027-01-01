import { cityDay, DEFAULT_CITY } from './destinations';
/**
 * Hotels in Baku: SAMPLE DATA, the same hotels, rooms and prices the approved hotel pages show
 * (generated from the design's data.py). The page, the API and the markdown twin must always agree.
 * When real hotels join, this catalogue moves to the database behind the same functions.
 */
export type Area = { id: string; name: string; line: string; airportMinutes: number };
export type Hotel = {
  /** Its city (ADR 0053). Left out: the launch city, where every sample entry is today. */
  city?: string;
  id: string;
  name: string;
  area: string;
  stars: 3 | 4 | 5;
  score: number;
  reviews: number;
  /** Price a night for the cheapest double room, AZN. */
  from: number;
  facilities: string[];
  /** true: live availability, confirmed at once. false: the hotel answers within 30 minutes. */
  confirmsAtOnce: boolean;
  /** How the hotel takes payment at its desk, or null when it does not offer pay at the hotel. */
  payAtHotel: string | null;
  seaView: boolean;
};
export type Room = { id: string; name: string; people: number; factor: number; sizeM2: number; beds: string };

export const AREAS: Area[] = [
  {"id": "old-city", "name": "Old City", "line": "Quiet stone lanes inside the walls, everything on foot", "airportMinutes": 35},
  {"id": "seafront", "name": "Seafront", "line": "The promenade and the bay across the road", "airportMinutes": 30},
  {"id": "nizami", "name": "Nizami Street", "line": "Shops, cafés and late evenings, close to the metro", "airportMinutes": 30},
  {"id": "white-city", "name": "White City", "line": "New buildings and wide streets, nearer to the airport", "airportMinutes": 30},
];

export const HOTELS: Hotel[] = [
  {"id": "fountain", "name": "Fountain Street Hotel", "area": "nizami", "stars": 4, "score": 8.8, "reviews": 486, "from": 115, "facilities": ["wifi", "rest", "desk", "lift", "family", "bar", "laundry", "shuttle"], "confirmsAtOnce": true, "payAtHotel": "cash or card", "seaView": false},
  {"id": "fig-tree", "name": "Fig Tree House", "area": "old-city", "stars": 3, "score": 9.1, "reviews": 214, "from": 90, "facilities": ["wifi", "family", "pet", "laundry", "shuttle"], "confirmsAtOnce": false, "payAtHotel": "cash", "seaView": false},
  {"id": "harbour", "name": "Harbour Light Hotel", "area": "seafront", "stars": 4, "score": 8.6, "reviews": 731, "from": 160, "facilities": ["wifi", "rest", "gym", "desk", "lift", "family", "bar", "step", "laundry", "shuttle"], "confirmsAtOnce": true, "payAtHotel": "card", "seaView": true},
  {"id": "lantern", "name": "Lantern Court", "area": "old-city", "stars": 4, "score": 9.0, "reviews": 368, "from": 145, "facilities": ["wifi", "rest", "desk", "bar", "laundry", "shuttle", "spa"], "confirmsAtOnce": false, "payAtHotel": "cash or card", "seaView": false},
  {"id": "acacia", "name": "Acacia Rooms", "area": "nizami", "stars": 3, "score": 7.9, "reviews": 152, "from": 70, "facilities": ["wifi", "lift", "laundry", "shuttle"], "confirmsAtOnce": false, "payAtHotel": null, "seaView": false},
  {"id": "boulevard", "name": "Boulevard Grand", "area": "seafront", "stars": 5, "score": 9.2, "reviews": 1048, "from": 290, "facilities": ["wifi", "rest", "park", "pool", "spa", "gym", "desk", "lift", "family", "bar", "step", "laundry", "shuttle"], "confirmsAtOnce": true, "payAtHotel": "card", "seaView": true},
  {"id": "white-quay", "name": "White Quay Hotel", "area": "white-city", "stars": 4, "score": 8.4, "reviews": 297, "from": 120, "facilities": ["wifi", "rest", "park", "gym", "desk", "lift", "family", "step", "laundry", "shuttle"], "confirmsAtOnce": true, "payAtHotel": "cash or card", "seaView": false},
  {"id": "stone-gate", "name": "Stone Gate Hotel", "area": "old-city", "stars": 4, "score": 8.3, "reviews": 190, "from": 150, "facilities": ["wifi", "rest", "desk", "bar", "pet", "laundry", "shuttle"], "confirmsAtOnce": false, "payAtHotel": null, "seaView": false},
  {"id": "gallery", "name": "The Gallery Hotel", "area": "nizami", "stars": 5, "score": 8.9, "reviews": 544, "from": 210, "facilities": ["wifi", "rest", "park", "pool", "spa", "gym", "desk", "lift", "bar", "step", "laundry", "shuttle"], "confirmsAtOnce": true, "payAtHotel": null, "seaView": false},
  {"id": "north-wind", "name": "North Wind Hotel", "area": "nizami", "stars": 3, "score": 8.1, "reviews": 263, "from": 78, "facilities": ["wifi", "desk", "lift", "family", "laundry", "shuttle"], "confirmsAtOnce": false, "payAtHotel": "cash", "seaView": false},
  {"id": "pier", "name": "Pier House", "area": "seafront", "stars": 4, "score": 8.7, "reviews": 176, "from": 175, "facilities": ["wifi", "rest", "bar", "park", "pet", "laundry", "shuttle"], "confirmsAtOnce": false, "payAtHotel": "cash or card", "seaView": true},
  {"id": "caravan", "name": "The Caravan House", "area": "old-city", "stars": 5, "score": 9.4, "reviews": 321, "from": 240, "facilities": ["wifi", "rest", "spa", "desk", "bar", "step", "laundry", "shuttle", "pool"], "confirmsAtOnce": true, "payAtHotel": null, "seaView": false},
  {"id": "new-harbour", "name": "New Harbour Suites", "area": "white-city", "stars": 5, "score": 8.5, "reviews": 138, "from": 220, "facilities": ["wifi", "rest", "park", "pool", "gym", "desk", "lift", "family", "step", "laundry", "shuttle"], "confirmsAtOnce": true, "payAtHotel": null, "seaView": false},
];

/** Rooms every hotel of a star level has; price a night = the hotel "from" price x factor. */
export const ROOMS: Record<3 | 4 | 5, Room[]> = {
  3: [
    {"id": "double", "name": "Double room", "people": 2, "factor": 1, "sizeM2": 16, "beds": "1 large bed"},
    {"id": "twin", "name": "Twin room", "people": 2, "factor": 1.06, "sizeM2": 17, "beds": "2 single beds"},
    {"id": "triple", "name": "Family room", "people": 4, "factor": 1.5, "sizeM2": 26, "beds": "1 large bed and 2 single beds"},
  ],
  4: [
    {"id": "double", "name": "Double room", "people": 2, "factor": 1, "sizeM2": 22, "beds": "1 large bed"},
    {"id": "twin", "name": "Twin room", "people": 2, "factor": 1.05, "sizeM2": 22, "beds": "2 single beds"},
    {"id": "family", "name": "Family room", "people": 4, "factor": 1.55, "sizeM2": 34, "beds": "1 large bed and 2 single beds"},
  ],
  5: [
    {"id": "double", "name": "Deluxe double room", "people": 2, "factor": 1, "sizeM2": 30, "beds": "1 very large bed"},
    {"id": "twin", "name": "Deluxe twin room", "people": 2, "factor": 1.04, "sizeM2": 30, "beds": "2 single beds"},
    {"id": "suite", "name": "Suite with a living room", "people": 4, "factor": 1.8, "sizeM2": 56, "beds": "1 very large bed and a sofa bed"},
  ],
};

export type RateKind = 'low' | 'flex';
export type Rate = { kind: RateKind; breakfast: boolean; freeCancellation: boolean; perNight: number };

const DAY = 864e5;
const dayMs = (d: string) => Date.parse(`${d}T00:00:00Z`);
export const nightsOf = (checkIn: string, checkOut: string) => Math.round((dayMs(checkOut) - dayMs(checkIn)) / DAY);
export const addDays = (d: string, n: number) => new Date(dayMs(d) + n * DAY).toISOString().slice(0, 10);
/** Today in Baku (UTC+4), as YYYY-MM-DD. */
export const bakuToday = (now = new Date()) => cityDay(null, now);

/** The last day to cancel for free: 2 days before arrival, if that is still ahead (the design's default; a hotel can change it). */
export function lastFreeDay(checkIn: string, now = new Date()): string | null {
  const d = addDays(checkIn, -2);
  return d > bakuToday(now) ? d : null;
}

/** Two prices per room, as on the page: no refund (cheapest) and breakfast + free cancellation (14% more, 10% at 5 stars). */
export function rates(h: Hotel, r: Room, checkIn: string, now = new Date()): Rate[] {
  const b = h.from * r.factor,
    five = h.stars === 5;
  return [
    { kind: 'low', breakfast: five, freeCancellation: false, perNight: Math.round(b) },
    { kind: 'flex', breakfast: true, freeCancellation: Boolean(lastFreeDay(checkIn, now)), perNight: Math.round(b * (five ? 1.1 : 1.14)) },
  ];
}

export const roomsOf = (h: Hotel) => ROOMS[h.stars];
export const hotelById = (id: string) => HOTELS.find((h) => h.id === id);
export const fits = (r: Room, people: number, rooms: number) => r.people * rooms >= people;

/** The city of a catalogue entry (ADR 0053). */
export const hotelCity = (x: { city?: string }) => x.city ?? DEFAULT_CITY;
