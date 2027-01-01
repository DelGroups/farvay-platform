import { z } from 'zod';
import { AREAS, type Hotel, type Room } from '@/lib/hotels';

/**
 * What a traveller wants from a hotel stay, beyond dates and guests (ADR 0033). Every wish is optional: the more
 * the traveller says, the better the hotels can match it. Hotels see these wishes, never who asks.
 */
export const FACILITY_NAMES: Record<string, string> = {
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

const facility = z.enum(Object.keys(FACILITY_NAMES) as [string, ...string[]]);
const area = z.enum(AREAS.map((a) => a.id) as [string, ...string[]]);

export const Wants = z
  .object({
    /** Star levels the traveller accepts, e.g. [4, 5] for "4 stars or more". */
    stars: z.array(z.union([z.literal(3), z.literal(4), z.literal(5)])).max(3).optional(),
    /** The smallest room the traveller accepts, in square metres. */
    minRoomM2: z.number().int().min(10).max(200).optional(),
    /** 'big': one large bed; 'twin': two single beds. Left out: any beds. */
    beds: z.enum(['big', 'twin']).optional(),
    breakfast: z.boolean().optional(),
    freeCancellation: z.boolean().optional(),
    seaView: z.boolean().optional(),
    /** Facilities the hotel must have (ids as in GET /api/v1/hotels). */
    facilities: z.array(facility).max(14).optional(),
    /** Parts of the city the traveller accepts. */
    areas: z.array(area).max(AREAS.length).optional(),
  })
  .strict();
export type Wants = z.infer<typeof Wants>;

/** Drops empty wishes so that "nothing asked" is stored as null, not as an empty object. */
export function cleanWants(w: Wants | undefined | null): Wants | null {
  if (!w) return null;
  const out: Wants = {};
  if (w.stars?.length) out.stars = [...new Set(w.stars)].sort();
  if (w.minRoomM2) out.minRoomM2 = w.minRoomM2;
  if (w.beds) out.beds = w.beds;
  if (w.breakfast) out.breakfast = true;
  if (w.freeCancellation) out.freeCancellation = true;
  if (w.seaView) out.seaView = true;
  if (w.facilities?.length) out.facilities = [...new Set(w.facilities)];
  if (w.areas?.length) out.areas = [...new Set(w.areas)];
  return Object.keys(out).length ? out : null;
}

/** Does the hotel itself (not a room) fit the wishes? */
export function hotelFits(h: Hotel, w: Wants | null) {
  if (!w) return true;
  return (
    (!w.stars || w.stars.includes(h.stars)) &&
    (!w.seaView || h.seaView) &&
    (!w.areas || w.areas.includes(h.area)) &&
    (w.facilities ?? []).every((f) => h.facilities.includes(f))
  );
}

/** Does a room fit the wishes? The twin room is the only one with two single beds, as on the page. */
export function roomFits(r: Room, w: Wants | null) {
  if (!w) return true;
  return (!w.minRoomM2 || r.sizeM2 >= w.minRoomM2) && (!w.beds || (w.beds === 'twin') === (r.id === 'twin'));
}

export function rateFits(rate: { breakfast: boolean; freeCancellation: boolean }, w: Wants | null) {
  if (!w) return true;
  return (!w.breakfast || rate.breakfast) && (!w.freeCancellation || rate.freeCancellation);
}

/** The wishes as short English lines, for the hotel's panel, emails and the markdown twin. */
export function describeWants(w: Wants | null | undefined): string[] {
  if (!w) return [];
  const lines: string[] = [];
  if (w.stars?.length) {
    const s = [...w.stars].sort();
    const min = s[0]!;
    // [4, 5] reads "4 stars or more"; [3, 5] stays as it is.
    const fromMin = s.length > 1 && s.every((x, i) => x === min + i) && s[s.length - 1] === 5;
    lines.push(fromMin ? `${min} stars or more` : `${s.join(' or ')} stars`);
  }
  if (w.minRoomM2) lines.push(`Room ${w.minRoomM2} m² or more`);
  if (w.beds) lines.push(w.beds === 'twin' ? 'Two single beds' : 'One large bed');
  if (w.breakfast) lines.push('Breakfast included');
  if (w.freeCancellation) lines.push('Free cancellation');
  if (w.seaView) lines.push('Sea view');
  for (const f of w.facilities ?? []) lines.push(FACILITY_NAMES[f] ?? f);
  if (w.areas?.length) lines.push(`Area: ${w.areas.map((a) => AREAS.find((x) => x.id === a)?.name ?? a).join(', ')}`);
  return lines;
}
