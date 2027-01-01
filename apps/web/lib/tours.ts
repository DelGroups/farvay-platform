import { cityMoment, DEFAULT_CITY } from './destinations';
/*
 * Tours from Baku with a guide (ADR 0027), as the approved tour pages (W13) show them.
 * Prices, companies, group days and seats are the page's samples until real tour companies join.
 * Distances and drive times are real roads. Rules approved by Del with the pages (2027-01-01 Baku time):
 * free cancel until 24 hours before a day tour and 3 days before a tour with a night; a small group goes with
 * 4 people or more; children up to 11 pay half in a group; Khinalig and Ganja/Goygol only April to November.
 */

export type TourMode = 'private' | 'group';
export type TourCar = 'suv' | 'van';

export type Tour = {
  /** Its city (ADR 0053). Left out: the launch city, where every sample entry is today. */
  city?: string;
  id: string;
  name: string;
  days: 1 | 2;
  km: number;
  /** Start in Baku, local time, before any change the traveller asks for. */
  start: string;
  /** Back in Baku on the last day, at the usual start time. */
  back: string;
  /** Months it goes (1-12), or null for all year. */
  months: number[] | null;
  /** Small group: price per adult in AZN, weekdays (0 = Sunday), most people. Null: private only. */
  group: { price: number; days: number[]; max: number } | null;
  /** Private: about this much for the whole car in AZN, SUV (up to 3) and van (up to 6). */
  private: { suv: number; van: number };
  /** A two-day tour adds this per person for the hotel night. */
  nightPerPerson: number;
  /** The first thing not in the price, for one adult (tickets): companies may include it. */
  tickets: number;
};

export const TOURS: Tour[] = [
  { id: 'sheki', name: 'Shamakhi, Lahij and Sheki', days: 2, km: 654, start: '08:00', back: '19:20', months: null, group: { price: 240, days: [5, 6], max: 12 }, private: { suv: 560, van: 800 }, nightPerPerson: 45, tickets: 46 },
  { id: 'khinalig', name: 'Khinalig, a village in the clouds', days: 1, km: 436, start: '07:00', back: '18:35', months: [4, 5, 6, 7, 8, 9, 10, 11], group: { price: 95, days: [6, 0], max: 6 }, private: { suv: 290, van: 460 }, nightPerPerson: 0, tickets: 7 },
  { id: 'gobustan', name: 'Gobustan and the mud volcanoes', days: 1, km: 124, start: '09:00', back: '14:15', months: null, group: { price: 45, days: [0, 1, 2, 3, 4, 5, 6], max: 16 }, private: { suv: 120, van: 170 }, nightPerPerson: 0, tickets: 30 },
  { id: 'lahij', name: 'Lahij and Shamakhi in a day', days: 1, km: 344, start: '08:00', back: '17:25', months: null, group: { price: 70, days: [2, 4, 6, 0], max: 12 }, private: { suv: 220, van: 300 }, nightPerPerson: 0, tickets: 7 },
  { id: 'fire', name: 'The land of fire, before dark', days: 1, km: 59, start: '15:00', back: '18:20', months: null, group: { price: 35, days: [0, 1, 2, 3, 4, 5, 6], max: 16 }, private: { suv: 90, van: 130 }, nightPerPerson: 0, tickets: 25 },
  { id: 'gabala', name: 'Gabala, over the forest', days: 1, km: 434, start: '07:30', back: '18:30', months: null, group: { price: 85, days: [3, 6], max: 12 }, private: { suv: 260, van: 350 }, nightPerPerson: 0, tickets: 20 },
  { id: 'ganja', name: 'Ganja and the lake of Goygol', days: 2, km: 784, start: '08:00', back: '18:50', months: [4, 5, 6, 7, 8, 9, 10, 11], group: null, private: { suv: 560, van: 780 }, nightPerPerson: 45, tickets: 5 },
  { id: 'lankaran', name: 'Tea gardens and the Talysh hills', days: 2, km: 592, start: '08:00', back: '17:20', months: null, group: null, private: { suv: 520, van: 720 }, nightPerPerson: 45, tickets: 14 },
];

export const tourById = (id: string) => TOURS.find((t) => t.id === id);

/** The guide takes a seat: an SUV carries 3 travellers, a van 6. Bag points as on the page. */
export const TOUR_CARS: Record<TourCar, { people: number; points: number }> = { suv: { people: 3, points: 10 }, van: { people: 6, points: 14 } };
export const TOUR_BAGS = { cabin: 1, medium: 2, large: 3, xl: 4, stroller: 2, sport: 4 } as const;
export type TourBags = Record<keyof typeof TOUR_BAGS, number>;
export const bagPoints = (b: TourBags) => (Object.keys(TOUR_BAGS) as (keyof typeof TOUR_BAGS)[]).reduce((s, k) => s + (b[k] ?? 0) * TOUR_BAGS[k], 0);

export const GROUP_MIN = 4;
export const GROUP_START_PLACE = 'Baku railway station, main door on 28 May Street';
export const LANGS = ['English', 'Russian', 'Azerbaijani', 'Turkish', 'German', 'Arabic'] as const;

const dayIndex = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();
export const plusDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

/** Goes in that month at all (Khinalig and Goygol: the roads close with snow). */
export const inSeason = (t: Tour, day: string) => !t.months || t.months.includes(Number(day.slice(5, 7)));
/** The small group goes on that weekday. */
export const groupGoes = (t: Tour, day: string) => !!t.group && t.group.days.includes(dayIndex(day));

/** People already in a group on a day: the page's sample number, the same whenever it is asked. */
export function sampleSold(t: Tour, day: string) {
  if (!t.group) return 0;
  let h = 7;
  for (const c of t.id + day) h = (h * 31 + c.charCodeAt(0)) % 9973;
  return h % (t.group.max - 1);
}

/** Children up to 11 pay half (rounded up) in a group. In AZN. */
export const groupPrice = (t: Tour, adults: number, children: number) => (t.group ? t.group.price * adults + Math.ceil(t.group.price / 2) * children : 0);
/** The usual price of a private tour for the whole car, before companies answer. In AZN. */
export const privatePrice = (t: Tour, car: TourCar, people: number) => t.private[car] + t.nightPerPerson * people;

/** Start time after the traveller's change (private: up to an hour earlier or later, in half hours). */
export function startAt(t: Tour, shiftMinutes: number) {
  const m = Number(t.start.slice(0, 2)) * 60 + Number(t.start.slice(3)) + shiftMinutes;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** Baku is UTC+4 all year. The moment the tour starts, as a Date. */
export const startMoment = (day: string, hhmm: string) => cityMoment(null, day, hhmm);

/** Free to cancel until 24 hours before a day tour starts, 3 days before a tour with a night. */
export const freeCancelUntil = (t: Tour, day: string, hhmm: string) => new Date(startMoment(day, hhmm).getTime() - (t.days === 2 ? 72 : 24) * 3600e3);

/** The page's sample tour companies: price factor, what is in the price, the car's year, the guide's languages. */
export const SAMPLE_TOUR_COMPANIES = [
  { id: 'silk-gate', name: 'Silk Gate Travel', rating: 49, reviews: 64, f: 1.0, tickets: true, lunch: false, carYear: 2023, langs: ['English', 'Russian'], note: 'The guide grew up in the region.' },
  { id: 'old-road', name: 'Old Road Tours', rating: 47, reviews: 118, f: 0.88, tickets: false, lunch: false, carYear: 2020, langs: ['English'], note: 'You can start an hour later if you like.' },
  { id: 'highland', name: 'Highland Days', rating: 49, reviews: 41, f: 1.2, tickets: true, lunch: true, carYear: 2025, langs: ['English', 'Azerbaijani'], note: 'A photo stop wherever you ask.' },
] as const;

/** The city of a catalogue entry (ADR 0053). */
export const tourCity = (x: { city?: string }) => x.city ?? DEFAULT_CITY;
