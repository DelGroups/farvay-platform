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

export const ROADS: Road[] = [
  {
    id: 'gyd-city-centre',
    from: { id: 'gyd', name: 'Heydar Aliyev International Airport (GYD)' },
    to: { id: 'city-centre', name: 'Baku city centre' },
    km: 23,
    minutes: 30,
    base: { sedan: 28, van: 45 },
  },
];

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
