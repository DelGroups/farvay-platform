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
 * (D class or full size). Above it the class cannot be chosen, on the page and in the API. Ride2Room never suggests a car
 * from the luggage; whether the bags fit is the driver's call when pricing.
 * Luggage is counted in points (LUGGAGE_POINTS); the page never shows points, only an example such as
 * "2 large bags and 1 cabin bag". Numbers APPROVED by Del 2026-12-28 (docs in the project folder, vehicle-classes.md);
 * the live values are the setting row `transfer.capacity`, replaceable without a code change.
 */
export type Capacity = { people: number; points: number };
export type CapacityTable = Record<string, Capacity>; // key `${car}.${level}`
export const CAPACITY_SAMPLE: CapacityTable = {
  'sedan.economy': { people: 4, points: 7 },
  'sedan.comfort': { people: 4, points: 8 },
  'sedan.premium': { people: 4, points: 8 },
  'suv.comfort': { people: 4, points: 10 },
  'suv.premium': { people: 4, points: 10 },
  'van.economy': { people: 7, points: 14 },
  'van.comfort': { people: 7, points: 14 },
  'van.premium': { people: 7, points: 16 },
};
export const capacityOf = (t: CapacityTable, car: CarType, level: Level): Capacity | undefined => t[`${car}.${level}`];

/** Luggage sizes the traveller states with every request (approximate, shown beside each size). */
export const BAG_SIZES = {
  cabin: { name: 'Cabin bag', size: 'up to 55 × 40 × 23 cm' },
  medium: { name: 'Medium suitcase', size: 'up to 68 × 45 × 28 cm' },
  large: { name: 'Large suitcase', size: 'up to 78 × 52 × 31 cm' },
  xl: { name: 'Extra large', size: 'up to 85 × 58 × 34 cm; anything bigger is a special item' },
} as const;
export type BagSize = keyof typeof BAG_SIZES;

/** Things that are not suitcases. `other` is described in the note and has no points: the driver judges it. */
export const SPECIAL_ITEMS = {
  stroller: 'Stroller',
  wheelchair: 'Wheelchair',
  skis_golf: 'Skis or golf bag',
  bike: 'Bike',
  other: 'Something else big',
} as const;
export type SpecialItem = keyof typeof SPECIAL_ITEMS;

/** Space each piece takes (1 point is about 35 litres; one backpack or handbag per person is free). Sports items (skis, golf, bike) go only in an SUV or a van. */
export const LUGGAGE_POINTS: Record<BagSize | SpecialItem, number> = {
  cabin: 1, medium: 2, large: 3, xl: 4,
  stroller: 2, wheelchair: 3, skis_golf: 3, bike: 4, other: 0,
};
const SPORTS: SpecialItem[] = ['skis_golf', 'bike'];

export type Luggage = Record<BagSize, number> & { special: { kind: SpecialItem; note?: string }[] };

export const luggagePieces = (l: Luggage) => l.cabin + l.medium + l.large + l.xl + l.special.length;
export const luggagePoints = (l: Luggage) =>
  (['cabin', 'medium', 'large', 'xl'] as BagSize[]).reduce((n, k) => n + l[k] * LUGGAGE_POINTS[k], 0) +
  l.special.reduce((n, i) => n + LUGGAGE_POINTS[i.kind], 0);

/** Why these people and this luggage cannot go in this class, or null when they are within its published maximum. */
export function overCapacity(c: Capacity, car: CarType, name: string, people: number, l: Luggage | null): { field: string; message: string } | null {
  if (people > c.people) return { field: 'people', message: `A ${name} takes up to ${c.people} people. Choose a bigger car.` };
  if (!l) return null;
  if (car === 'sedan' && l.special.some((i) => SPORTS.includes(i.kind)))
    return { field: 'luggage', message: 'Skis, golf bags and bikes go only in an SUV or a van. Choose a bigger car.' };
  if (luggagePoints(l) > c.points) return { field: 'luggage', message: `This luggage does not fit a ${name}. Choose a bigger car.` };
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
/** Rough points of the known places (public map positions), for "how far is the driver" until the maps account gives road distances. */
export const PLACE_POINT: Record<string, { lat: number; lng: number }> = {
  gyd: { lat: 40.4675, lng: 50.0467 },
  'city-centre': { lat: 40.37, lng: 49.838 },
  'sea-breeze': { lat: 40.588, lng: 50.052 },
  gobustan: { lat: 40.11, lng: 49.383 },
  gabala: { lat: 40.981, lng: 47.846 },
  shahdag: { lat: 41.43, lng: 48.29 },
};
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
      luggagePoints: capacity[`${car}.${level}`]?.points ?? 0,
      carYear: LEVELS[level].year,
      inside: LEVELS[level].inside,
      price: price(road, car, level) as number,
      currency: TERMS.currency,
      book: `/baku/transfers#transfer--${road.from.id}--${road.to.id}--${car}-${level}`,
    })),
  );
}
