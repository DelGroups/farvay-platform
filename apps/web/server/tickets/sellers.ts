import { and, eq, sql } from 'drizzle-orm';
import { sampleSeats, type Place } from '@/lib/tickets';
import type { SellerId } from '@/lib/ticket-data';
import type { Db } from '../db';
import { ticketItem, ticketOrder } from '../db/schema';
import { ApiError } from '../errors';
import { newRef } from '../ids';

/*
 * Who sells the ticket (ADR 0034). Tickets are fixed price, with no offers: the seller's price is the price.
 * The order flow is the same for every seller:
 *   hold   when the order is made: the seller keeps the tickets while the traveller pays (the order's time to pay);
 *   issue  once paid: the seller gives each ticket its entry code;
 *   cancel when the traveller cancels within the ticket's own rule: the seller must agree before money goes back;
 *   release when an unpaid order ends: the held tickets go back to the seller.
 * "own" is a company in our partner panel (the boat): seats are counted here and the code is our door code.
 * "city-seller" stands in for the city's ticket seller until a contract is signed: it keeps no stock limit,
 * gives codes in its own form and never refuses a cancel within the rule. A real seller replaces only this adapter.
 */

export type SellerLine = {
  placeId: string;
  /** A sight or the boat; absent for an event (ADR 0036), whose seats are checked by the event service under a lock. */
  place?: Place;
  /** Events: the seats or areas held, one per ticket. */
  seats?: string[];
  day: string;
  slot?: string;
  people: number;
  quantities: Record<string, number>;
  comboId?: string;
};

export type Seller = {
  id: SellerId;
  /** Shown to travellers and agents. */
  name: string;
  /** How the ticket is shown at the entrance. */
  entry: string;
  /** Keep the tickets while the traveller pays. Returns the seller's hold reference. 409 when there is no room. */
  hold(tx: Db, lines: SellerLine[], until: Date, now: Date): Promise<string>;
  /** Once paid: one entry code per ticket line, in the same order as the lines. */
  issue(tx: Db, holdRef: string, lines: { id: string; placeId: string }[]): Promise<string[]>;
  /** Ask the seller to take the tickets back. false = the seller refuses (no money goes back). */
  cancel(tx: Db, holdRef: string, codes: (string | null)[]): Promise<boolean>;
  /** An unpaid order ended: the seller may sell the tickets again. */
  release(tx: Db, holdRef: string): Promise<void>;
};

/** Sold tickets (people) for a boat departure, paid or still waiting for payment. */
export async function soldFor(db: Db, placeId: string, day: string, slot: string, now = new Date()) {
  const [row] = await db
    .select({ n: sql<number>`coalesce(sum(${ticketItem.people}), 0)` })
    .from(ticketItem)
    .innerJoin(ticketOrder, eq(ticketItem.orderId, ticketOrder.id))
    .where(
      and(
        eq(ticketItem.placeId, placeId),
        eq(ticketItem.day, day),
        eq(ticketItem.slot, slot),
        sql`(${ticketOrder.status} = 'paid' or (${ticketOrder.status} = 'awaiting_payment' and ${ticketOrder.dueAt} > ${now.toISOString()}))`,
      ),
    );
  return Number(row?.n ?? 0);
}

/** A short code for the door: easy to read aloud, no 0/O or 1/I. */
const doorCode = () => newRef('T').slice(2);

const own: Seller = {
  id: 'own',
  name: 'Ride2Room partner',
  entry: 'Show the code at the gate. The seller checks it once.',
  async hold(tx, lines, _until, now) {
    // The boat: seats are checked under a lock, so two people cannot take the last seat.
    for (const l of lines.filter((x) => x.place?.slots)) {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`ticket:${l.placeId}:${l.day}:${l.slot}`}))`);
      const left = sampleSeats(l.day, l.slot!) - (await soldFor(tx, l.placeId, l.day, l.slot!, now));
      if (left < l.people) throw new ApiError(409, 'not_enough_seats', left > 0 ? `Only ${left} seats are left at ${l.slot}.` : `The ${l.slot} boat is full.`, { left: Math.max(0, left) });
    }
    return newRef('OH');
  },
  async issue(tx, _holdRef, lines) {
    const codes: string[] = [];
    for (const i of lines) {
      // Unique among the place's tickets, so the door check finds exactly one.
      let code = doorCode();
      for (let n = 0; n < 5; n++) {
        const [taken] = await tx.select({ id: ticketItem.id }).from(ticketItem).where(and(eq(ticketItem.placeId, i.placeId), eq(ticketItem.code, code)));
        if (!taken && !codes.includes(code)) break;
        code = doorCode();
      }
      codes.push(code);
    }
    return codes;
  },
  async cancel() {
    return true;
  },
  async release() {},
};

/** Stand-in for the city's ticket seller: no real tickets, no calls outside Ride2Room. */
const citySeller: Seller = {
  id: 'city-seller',
  name: 'City ticket seller (sample)',
  entry: 'Show the code at the entrance. Sample seller: not valid at the gate yet.',
  async hold() {
    return newRef('CH');
  },
  async issue(_tx, _holdRef, lines) {
    return lines.map(() => newRef('C').slice(2));
  },
  async cancel() {
    return true;
  },
  async release() {},
};

const SELLERS: Record<SellerId, Seller> = { own, 'city-seller': citySeller };

/** A seller named in the catalogue or on a ticket. An unknown id is a bug: it must never fall back to another seller. */
export function sellerById(id: string): Seller {
  const s = SELLERS[id as SellerId];
  if (!s) throw new Error(`Unknown ticket seller: ${id}`);
  return s;
}

const CODE = /^[A-Z0-9-]{4,40}$/;
/** What a seller returns is data: exactly one code per ticket, in a strict form, or nothing is stored. */
export async function issueCodes(s: Seller, tx: Db, holdRef: string, lines: { id: string; placeId: string }[]): Promise<string[]> {
  const codes = await s.issue(tx, holdRef, lines);
  if (!Array.isArray(codes) || codes.length !== lines.length || !codes.every((c) => typeof c === 'string' && CODE.test(c)))
    throw new Error(`Ticket seller ${s.id} returned entry codes in an unexpected form`);
  return codes;
}
