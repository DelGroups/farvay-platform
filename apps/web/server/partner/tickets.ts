import { and, eq, gte, lte } from 'drizzle-orm';
import { z } from 'zod';
import { addDays, bakuToday } from '@/lib/hotels';
import { placeById, sampleSeats } from '@/lib/tickets';
import type { Db } from '../db';
import { ticketItem, ticketOrder } from '../db/schema';
import { ApiError } from '../errors';
import { record } from '../events';
import type { Partner } from './service';

/**
 * A ticket seller's side of the partner panel (ADR 0014): who comes at each time over the next days, and the check of a
 * ticket code at the door. Every call is checked against the company's own place (provider.listing).
 * The seller sees counts and money per departure; at the door, the first name on the order. Never email or phone.
 */

const notSeller = () => new ApiError(403, 'not_a_ticket_seller', 'This page is for ticket sellers on Ride2Room.');

function placeOf(p: Partner) {
  if (p.company.service !== 'ticket' || !p.company.listing) throw notSeller();
  const place = placeById(p.company.listing);
  if (!place) throw notSeller();
  return place;
}

const DAYS = 10;

/** Paid tickets per day and time, for today and the next nine days. Seats are the sample boat's until sellers type their own. */
export async function departuresFor(db: Db, p: Partner, now = new Date()) {
  const place = placeOf(p);
  const from = bakuToday(now);
  const to = addDays(from, DAYS - 1);
  const rows = await db
    .select({ i: ticketItem })
    .from(ticketItem)
    .innerJoin(ticketOrder, eq(ticketOrder.id, ticketItem.orderId))
    .where(and(eq(ticketItem.placeId, place.id), eq(ticketItem.seller, 'own'), eq(ticketOrder.status, 'paid'), gte(ticketItem.day, from), lte(ticketItem.day, to)));
  const out: { day: string; time: string | null; people: number; orders: number; checkedIn: number; total: number; seats: number | null; seatsLeft: number | null }[] = [];
  for (let n = 0; n < DAYS; n++) {
    const day = addDays(from, n);
    for (const time of place.slots ?? [null]) {
      const mine = rows.filter((r) => r.i.day === day && r.i.slot === time).map((r) => r.i);
      const people = mine.reduce((s, i) => s + i.people, 0);
      const seats = time ? sampleSeats(day, time) : null;
      out.push({
        day,
        time,
        people,
        orders: new Set(mine.map((i) => i.orderId)).size,
        checkedIn: mine.filter((i) => i.usedAt).reduce((s, i) => s + i.people, 0),
        total: mine.reduce((s, i) => s + i.priceMinor, 0) / 100,
        seats,
        seatsLeft: seats === null ? null : Math.max(0, seats - people),
      });
    }
  }
  return { place: { id: place.id, name: place.name }, departures: out };
}

export const DoorCheck = z.object({ code: z.string().trim().min(4).max(20) }).strict();

/**
 * The code under the ticket, checked at the door. A good ticket for today is marked used, once; a used one says when.
 * A code for another place, another seller or an unpaid order is "not known" (the same answer, so codes cannot be probed).
 */
export async function checkTicket(db: Db, p: Partner, input: z.infer<typeof DoorCheck>, now = new Date()) {
  const place = placeOf(p);
  const code = input.code.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^T(?=[A-Z0-9]{6}$)/, '');
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ i: ticketItem, o: ticketOrder })
      .from(ticketItem)
      .innerJoin(ticketOrder, eq(ticketOrder.id, ticketItem.orderId))
      .where(and(eq(ticketItem.placeId, place.id), eq(ticketItem.seller, 'own'), eq(ticketItem.code, code), eq(ticketOrder.status, 'paid')))
      .for('update');
    if (!row) return { result: 'unknown' as const };
    const { i, o } = row;
    const who = {
      firstName: o.guestName.trim().split(/\s+/)[0] ?? '',
      people: i.people,
      tickets: place.types.filter((t) => (i.quantities[t.id] ?? 0) > 0).map((t) => ({ type: t.name, count: i.quantities[t.id]! })),
      day: i.day,
      time: i.slot,
    };
    if (i.usedAt) return { result: 'used' as const, usedAt: i.usedAt.toISOString(), ...who };
    if (i.day !== bakuToday(now)) return { result: 'other_day' as const, ...who };
    await tx.update(ticketItem).set({ usedAt: now }).where(eq(ticketItem.id, i.id));
    await record(tx, 'ticket_order', o.id, 'ticket.checked_in', `user:${p.userId}`, { itemId: i.id, people: i.people });
    return { result: 'ok' as const, ...who };
  });
}
