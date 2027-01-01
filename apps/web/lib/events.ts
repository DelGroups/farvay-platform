/*
 * Seats and places for events (ADR 0036). The sample "already sold" seats are worked out exactly as the approved page
 * does it, so the page and the server agree; seats sold through Ride2Room are taken on top of them.
 */
import { BAND, EVENTS, HALLS, type Band, type EventItem, type Zone } from './event-data';

export { BAND, EVENTS, EVENT_KINDS, EVENT_SELLER, HALLS } from './event-data';
export type { Band, EventItem, Zone } from './event-data';

/** Most tickets in one order (the design's rule). */
export const EVENT_MAX = 6;

export const eventById = (id: string) => EVENTS.find((e) => e.id === id);

/** The design's seeded random number, 0..1. */
export function rnd(str: string) {
  let h = 2166136261;
  for (const c of str) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

export type Seat = {
  id: string;
  part: string;
  partName: string;
  row: number;
  num: number;
  col: number;
  block: number;
  band: Band;
  price: number;
  sampleTaken: boolean;
};

/** Every numbered seat of a session, with the sample seats that count as already sold. */
export function hallSeats(e: EventItem, si: number): Seat[] {
  if (!e.hall || !e.price) return [];
  const hall = HALLS[e.hall]!;
  const price = e.price;
  const out: Seat[] = [];
  const fill = si === 0 && e.id === 'the-nutcracker' ? 0.86 : 0.2 + 0.34 * rnd(e.id + 'fill' + si);
  for (const part of hall.parts) {
    for (let row = 1; row <= part.rows; row++) {
      let col = 0;
      part.blocks.forEach((n, block) => {
        for (let i = 0; i < n; i++, col++) {
          const band = hall.bands.find((b) => b[0] === part.id && row >= b[1] && row <= b[2] && b[3].includes(block))?.[4] as Band;
          const taken = rnd(`${e.id}|${si}|${part.id}${row}|${col >> 1}`) < fill + (band === 'P' ? 0.18 : 0);
          out.push({
            id: `${part.id}${row}-${col + 1}`,
            part: part.id,
            partName: part.name,
            row,
            num: col + 1,
            col,
            block,
            band,
            price: price[band]!,
            sampleTaken: taken,
          });
        }
      });
    }
  }
  return out;
}

/** Places still free in an area without numbered seats, before Ride2Room's own sales. */
export const zoneSampleLeft = (e: EventItem, si: number, z: Zone) => Math.max(0, Math.round(z[4] * (0.15 + 0.7 * rnd(e.id + si + z[0]))));

export const seatLabel = (s: Seat) => `${s.partName}, row ${s.row}, seat ${s.num}`;
export const bandName = (b: Band) => BAND[b];

/** Today's date in Baku (UTC+4 all year), as YYYY-MM-DD. */
export const bakuToday = (now: Date) => new Date(now.getTime() + 4 * 3_600_000).toISOString().slice(0, 10);

/**
 * The sessions as real dates. The sample programme rolls, like the approved page: each date is a number of days
 * from today in Baku, so session 1 of an event is always the same number of days ahead. Orders keep the real date.
 */
export function sessionsOf(e: EventItem, now: Date): [string, string][] {
  const today = Date.parse(bakuToday(now));
  return e.ses.map(([n, t]) => [new Date(today + n * 86_400_000).toISOString().slice(0, 10), t]);
}

/** When a session starts (Baku is UTC+4 all year). */
export function sessionStart(e: EventItem, si: number, now: Date) {
  const [day, time] = sessionsOf(e, now)[si]!;
  return new Date(`${day}T${time}:00+04:00`);
}

/** Until when a ticket for this session can be cancelled, or null when it cannot. */
export function eventCancelUntil(e: EventItem, si: number, now: Date) {
  if (!e.cancelRule) return null;
  return new Date(sessionStart(e, si, now).getTime() - e.cancelRule.hoursBefore * 3_600_000);
}
