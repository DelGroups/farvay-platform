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

export const CARS: Record<CarType, { name: string; people: number; bags: number }> = {
  sedan: { name: 'sedan', people: 3, bags: 3 },
  suv: { name: 'SUV', people: 5, bags: 5 },
  van: { name: 'van', people: 7, bags: 7 },
};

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

export function quotes(road: Road) {
  return (Object.keys(CLASSES) as CarType[]).flatMap((car) =>
    (Object.keys(CLASSES[car]) as Level[]).map((level) => ({
      car,
      level,
      name: `${LEVELS[level].name} ${CARS[car].name}`,
      people: CARS[car].people,
      bags: CARS[car].bags,
      carYear: LEVELS[level].year,
      inside: LEVELS[level].inside,
      price: price(road, car, level) as number,
      currency: TERMS.currency,
      book: `/baku/transfers#transfer--${road.from.id}--${road.to.id}--${car}-${level}`,
    })),
  );
}
