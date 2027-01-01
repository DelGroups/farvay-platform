/** Concerts, theatre and children's shows (site ADR 0036, approved event pages). Pure helpers; no relative imports (node tests). */
export type Session = { n: number; day: string; time: string; startsAt: string; bookable: boolean; cancelUntil: string | null };
export type EventPrice = { band?: string; area?: string; name: string; what?: string; price: number };
export type EventItem = {
  id: string;
  name: string;
  kind: { id: string; name: string };
  about: string;
  venue: { name: string; where: string; geo: string };
  runs: string;
  language: string;
  age: string;
  doorsOpen: string;
  more: string | null;
  seating: 'numbered' | 'areas';
  prices: EventPrice[];
  from: number;
  currency: string;
  cancelRule: string;
  sessions: Session[];
  maxTickets: number;
  seller: { id: string; name: string; entry: string };
  picture?: string;
};
export type Seat = { id: string; label: string; part: string; row: number; seat: number; band: string; price: number; free: boolean };
export type Area = { id: string; name: string; what: string; price: number; left: number };
export type EventSession = { event: EventItem; session: Session; seats: Seat[] | null; areas: Area[] | null; freeCount: number };

/** The pictures of the approved event pages, served by the site at /assets/events/p/<name>-s.webp, until the API names them. */
export const EVENT_PICS: Record<string, string> = {
  'little-carpet-weaver': 'puppet',
  'baku-jazz-nights': 'jazz',
  'the-nutcracker': 'ballet',
  'the-inspector': 'play',
  'mugham-and-strings': 'mugham',
  'winter-lights': 'openair',
  'peter-and-the-wolf': 'kids',
  'leyli-and-majnun': 'opera',
};
export const eventPicPath = (id: string, large = false) => {
  const p = EVENT_PICS[id];
  return p ? `/assets/events/p/${p}${large ? '' : '-s'}.webp` : null;
};

/** Price band colours of the approved hall plan; your seats are gold (the way), taken seats dim. */
export const BAND_COLOUR: Record<string, string> = { P: '#C3A6FF', A: '#6FB1FF', B: '#4FD6BA', C: '#FF9E7A' };

/** Parts of the hall in plan order, each with its rows in order. */
export function hallParts(seats: Seat[]): { part: string; rows: { row: number; seats: Seat[] }[]; free: number; from: number }[] {
  const parts = new Map<string, Map<number, Seat[]>>();
  for (const s of seats) {
    const rows = parts.get(s.part) ?? new Map<number, Seat[]>();
    rows.set(s.row, [...(rows.get(s.row) ?? []), s]);
    parts.set(s.part, rows);
  }
  return [...parts].map(([part, rows]) => {
    const all = [...rows.values()].flat();
    const free = all.filter((s) => s.free);
    return {
      part,
      rows: [...rows].sort((a, b) => a[0] - b[0]).map(([row, list]) => ({ row, seats: [...list].sort((a, b) => a.seat - b.seat) })),
      free: free.length,
      from: free.length ? Math.min(...free.map((s) => s.price)) : 0,
    };
  });
}

/**
 * "Let us choose": the best free seats side by side in one price band, nearest the stage, then nearest the middle
 * (the design's rule; parts after the first count as further back).
 */
export function bestSeats(seats: Seat[], band: string, n: number): Seat[] | null {
  const parts = hallParts(seats);
  let pick: Seat[] | null = null;
  let score = Infinity;
  parts.forEach((p, pi) => {
    for (const r of p.rows) {
      const inBand = r.seats;
      const width = inBand.length;
      for (let i = 0; i + n <= inBand.length; i++) {
        const run = inBand.slice(i, i + n);
        if (!run.every((s) => s.free && s.band === band)) continue;
        if (!run.every((s, k) => k === 0 || s.seat === run[k - 1]!.seat + 1)) continue;
        const mid = run.reduce((a, s) => a + s.seat, 0) / n;
        const sc = r.row * 3 + pi * 6 + Math.abs(mid - (width + 1) / 2);
        if (sc < score) {
          score = sc;
          pick = run;
        }
      }
    }
  });
  return pick;
}

export function orderTotal(s: EventSession, seatIds: string[], areas: Record<string, number>): number {
  if (s.seats) return s.seats.filter((x) => seatIds.includes(x.id)).reduce((a, x) => a + x.price, 0);
  return (s.areas ?? []).reduce((a, z) => a + (areas[z.id] ?? 0) * z.price, 0);
}

export const ticketCount = (seatIds: string[], areas: Record<string, number>) => seatIds.length + Object.values(areas).reduce((a, b) => a + b, 0);
