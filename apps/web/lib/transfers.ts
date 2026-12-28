/**
 * Fixed transfer prices, the same numbers the approved transfer page shows.
 * SAMPLE DATA until providers are onboarded; the page and this API must always agree.
 * Source of the numbers: the design's data.py (eight classes, type first, then level).
 */
export type CarType = 'sedan' | 'suv' | 'van';
export type Level = 'economy' | 'comfort' | 'premium';

export const LEVELS: Record<Level, { name: string; year: string; inside: string }> = {
  economy: { name: 'Economy', year: '2018 or newer', inside: 'Air conditioning' },
  comfort: { name: 'Comfort', year: '2021 or newer', inside: 'More legroom, water, phone charger' },
  premium: { name: 'Premium', year: '2024 or newer', inside: 'Leather seats, Wi-Fi, water, phone charger' },
};

export const CARS: Record<CarType, { name: string }> = {
  sedan: { name: 'sedan' },
  suv: { name: 'SUV' },
  van: { name: 'van' },
};

/**
 * Published maximum per class (type + level), Del 2026-12-28: an Economy sedan (C class) holds less than a Premium one
 * (D class or full size). Above it the class cannot be chosen, on the page and in the API. Farvay never suggests a car
 * from the luggage; whether the bags fit is the driver's call when pricing.
 * `pieces` = all pieces of luggage, `big` = large + extra large + special items.
 * SAMPLE numbers: the live values are the setting row `transfer.capacity` (replaceable without a code change), and
 * `people` stays equal to what the approved transfer page shows until that page is rebuilt with the researched numbers.
 */
export type Capacity = { people: number; pieces: number; big: number };
export type CapacityTable = Record<string, Capacity>; // key `${car}.${level}`
export const CAPACITY_SAMPLE: CapacityTable = {
  'sedan.economy': { people: 3, pieces: 3, big: 1 },
  'sedan.comfort': { people: 3, pieces: 4, big: 2 },
  'sedan.premium': { people: 3, pieces: 4, big: 2 },
  'suv.comfort': { people: 5, pieces: 6, big: 4 },
  'suv.premium': { people: 5, pieces: 7, big: 4 },
  'van.economy': { people: 7, pieces: 8, big: 6 },
  'van.comfort': { people: 7, pieces: 10, big: 7 },
  'van.premium': { people: 7, pieces: 10, big: 7 },
};
export const capacityOf = (t: CapacityTable, car: CarType, level: Level): Capacity | undefined => t[`${car}.${level}`];

/** Luggage sizes the traveller states with every request (approximate, shown beside each size). */
export const BAG_SIZES = {
  cabin: { name: 'Cabin bag', size: 'up to 55 × 40 × 20 cm' },
  medium: { name: 'Medium suitcase', size: 'up to 68 × 45 × 27 cm' },
  large: { name: 'Large suitcase', size: 'up to 78 × 52 × 31 cm' },
  xl: { name: 'Extra large', size: 'bigger than a large suitcase, or over 32 kg' },
} as const;
export type BagSize = keyof typeof BAG_SIZES;

/** Things that are not suitcases; each counts as a big piece. */
export const SPECIAL_ITEMS = {
  stroller: 'Stroller',
  wheelchair: 'Wheelchair',
  sports: 'Sports gear (skis, golf, bike)',
  other: 'Something else big',
} as const;
export type SpecialItem = keyof typeof SPECIAL_ITEMS;

export type Luggage = Record<BagSize, number> & { special: { kind: SpecialItem; note?: string }[] };

export const luggagePieces = (l: Luggage) => l.cabin + l.medium + l.large + l.xl + l.special.length;
export const luggageBig = (l: Luggage) => l.large + l.xl + l.special.length;

/** Why these people and this luggage cannot go in this class, or null when they are within its published maximum. */
export function overCapacity(c: Capacity, name: string, people: number, l: Luggage | null, bags: number): { field: string; message: string } | null {
  if (people > c.people) return { field: 'people', message: `A ${name} takes up to ${c.people} people. Choose a bigger car.` };
  const pieces = l ? luggagePieces(l) : bags;
  if (pieces > c.pieces) return { field: l ? 'luggage' : 'bags', message: `A ${name} takes up to ${c.pieces} pieces of luggage. Choose a bigger car.` };
  if (l && luggageBig(l) > c.big) return { field: 'luggage', message: `A ${name} takes up to ${c.big} large or special pieces. Choose a bigger car.` };
  return null;
}
/** Price factor on the road's base price. SUVs come only in Comfort and Premium. */
export const CLASSES: Record<CarType, Partial<Record<Level, number>>> = {
  sedan: { economy: 1, comfort: 1.25, premium: 1.95 },
  suv: { comfort: 1.5, premium: 2.3 },
  van: { economy: 1, comfort: 1.2, premium: 1.75 },
};

export type Road = {
  id: string;
  from: { id: string; name: string };
  to: { id: string; name: string };
  km: number;
  minutes: number;
  /** Base prices in AZN for the whole car: economy sedan and economy van. */
  base: { sedan: number; van: number };
};

const GYD = { id: 'gyd', name: 'Heydar Aliyev International Airport (GYD)' };
const CENTRE = { id: 'city-centre', name: 'Baku city centre' };
const road = (id: string, from: Road['from'], to: Road['to'], km: number, minutes: number, sedan: number, van: number): Road => ({
  id,
  from,
  to,
  km,
  minutes,
  base: { sedan, van },
});

/** The fixed-price roads, as on the approved transfer and Baku pages (design ROAD table). */
export const ROADS: Road[] = [
  road('gyd-city-centre', GYD, CENTRE, 23, 30, 28, 45),
  road('gyd-sea-breeze', GYD, { id: 'sea-breeze', name: 'Sea Breeze Resort' }, 34, 40, 38, 58),
  road('city-centre-gobustan', CENTRE, { id: 'gobustan', name: 'Gobustan' }, 62, 70, 62, 95),
  road('city-centre-gabala', CENTRE, { id: 'gabala', name: 'Gabala' }, 210, 195, 190, 270),
  road('city-centre-shahdag', CENTRE, { id: 'shahdag', name: 'Shahdag ski resort' }, 212, 225, 200, 285),
];

/** Place names people type, as the approved pages read them (airport, hotels in the centre, resorts). */
const PLACES: [RegExp, string][] = [
  [/airport|\bgyd\b/i, 'gyd'],
  [/sea ?breeze/i, 'sea-breeze'],
  [/gobustan/i, 'gobustan'],
  [/gabala|qabala/i, 'gabala'],
  [/shahdag/i, 'shahdag'],
  [/cent(re|er)|old city|fairmont|fountain|nizami|^baku$/i, 'city-centre'],
];
export const placeId = (name: string) => PLACES.find(([re]) => re.test(name.trim()))?.[1] ?? null;

/** The fixed-price road between two places, either way round, or null. */
export function findRoad(from: string, to: string) {
  const a = placeId(from),
    b = placeId(to);
  if (!a || !b) return null;
  return ROADS.find((r) => (r.from.id === a && r.to.id === b) || (r.from.id === b && r.to.id === a)) ?? null;
}

export const TERMS = {
  currency: 'AZN',
  priceIsFor: 'whole car',
  freeCancellationHoursBefore: 24,
  freeWaitingMinutes: { airport: 60, elsewhere: 15 },
  childSeats: 'free, up to 3',
  sample: true,
} as const;

export function price(road: Road, car: CarType, level: Level): number | null {
  const f = CLASSES[car][level];
  if (f === undefined) return null;
  const base = car === 'van' ? road.base.van : road.base.sedan;
  return Math.floor(base * f + 0.5);
}

export function quotes(road: Road, capacity: CapacityTable = CAPACITY_SAMPLE) {
  return (Object.keys(CLASSES) as CarType[]).flatMap((car) =>
    (Object.keys(CLASSES[car]) as Level[]).map((level) => ({
      car,
      level,
      name: `${LEVELS[level].name} ${CARS[car].name}`,
      people: capacity[`${car}.${level}`]?.people ?? 0,
      bags: capacity[`${car}.${level}`]?.pieces ?? 0,
      bigBags: capacity[`${car}.${level}`]?.big ?? 0,
      carYear: LEVELS[level].year,
      inside: LEVELS[level].inside,
      price: price(road, car, level) as number,
      currency: TERMS.currency,
      book: `/baku/transfers#transfer--${road.from.id}--${road.to.id}--${car}-${level}`,
    })),
  );
}
