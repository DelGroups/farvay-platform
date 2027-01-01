import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import {
  BAND,
  EVENT_KINDS,
  EVENT_MAX,
  EVENT_SELLER,
  EVENTS,
  eventById,
  eventCancelUntil,
  hallSeats,
  seatLabel,
  sessionStart,
  sessionsOf,
  zoneSampleLeft,
  type EventItem,
} from '@/lib/events';
import type { Db } from '../db';
import { ticketItem, ticketOrder, ticketPayment } from '../db/schema';
import { ApiError, notFound } from '../errors';
import { record } from '../events';
import { newId, newRef } from '../ids';
import { getSetting } from '../settings';
import { sellerById } from '../tickets/sellers';
import { getOrder, orderView } from '../tickets/service';

/*
 * Event tickets (ADR 0036): concerts, theatre and children's shows with dates, price bands and a seat plan.
 * Fixed prices set by the seller, no offers. One ticket per seat, at most EVENT_MAX in one order.
 * The seats are kept while the buyer types their details and pays (event.hold_minutes, 10 in the design).
 * Orders, payments, cancelling and My trips are the ticket orders' own (ticket_order / ticket_item, kind 'event').
 */

const actor = (userId: string) => `user:${userId}`;
const minPrice = (e: EventItem) => (e.price ? Math.min(...Object.values(e.price)) : Math.min(...e.zones!.map((z) => z[3])));

function eventView(e: EventItem, now: Date) {
  return {
    id: e.id,
    name: e.t,
    kind: { id: e.k, name: EVENT_KINDS.find((k) => k[0] === e.k)?.[1] ?? e.k },
    about: e.say,
    venue: { name: e.v, where: e.where, geo: e.geo },
    runs: e.runs,
    language: e.lang,
    age: e.age,
    doorsOpen: e.doors,
    more: e.more || null,
    seating: e.hall ? 'numbered' : 'areas',
    prices: e.price
      ? Object.entries(e.price).map(([band, price]) => ({
          band,
          name: BAND[band as keyof typeof BAND],
          price,
        }))
      : e.zones!.map((z) => ({
          area: z[0],
          name: z[1],
          what: z[2],
          price: z[3],
        })),
    from: minPrice(e),
    currency: 'AZN',
    cancelRule: e.cancel,
    sessions: sessionsOf(e, now).map(([day, time], i) => ({
      n: i + 1,
      day,
      time,
      startsAt: sessionStart(e, i, now).toISOString(),
      bookable: sessionStart(e, i, now) > now,
      cancelUntil: eventCancelUntil(e, i, now)?.toISOString() ?? null,
      links: {
        self: `/api/v1/events/${e.id}?session=${i + 1}`,
        page: `/baku/events#event-${e.id}${i ? `-s${i + 1}` : ''}`,
      },
    })),
    maxTickets: EVENT_MAX,
    seller: {
      id: EVENT_SELLER,
      name: sellerById(EVENT_SELLER).name,
      entry: sellerById(EVENT_SELLER).entry,
    },
    links: {
      self: `/api/v1/events/${e.id}`,
      page: `/baku/events#event-${e.id}`,
    },
  };
}

export function listEvents(now = new Date()) {
  return {
    events: EVENTS.map((e) => eventView(e, now)),
    currency: 'AZN',
    sample: true,
  };
}

/** Seats or areas sold through Ride2Room for one session: paid, or kept for someone who is paying now. */
async function soldSeats(db: Db, e: EventItem, si: number, now: Date) {
  const [day, time] = sessionsOf(e, now)[si]!;
  const rows = await db
    .select({ seat: ticketItem.seat })
    .from(ticketItem)
    .innerJoin(ticketOrder, eq(ticketItem.orderId, ticketOrder.id))
    .where(
      and(
        eq(ticketItem.kind, 'event'),
        eq(ticketItem.placeId, e.id),
        eq(ticketItem.day, day),
        eq(ticketItem.slot, time),
        sql`(${ticketOrder.status} = 'paid' or (${ticketOrder.status} = 'awaiting_payment' and ${ticketOrder.dueAt} > ${now.toISOString()}))`,
      ),
    );
  return rows.map((r) => r.seat ?? '');
}

async function availability(db: Db, e: EventItem, si: number, now: Date) {
  const sold = await soldSeats(db, e, si, now);
  if (e.hall) {
    const taken = new Set(sold);
    return {
      seats: hallSeats(e, si).map((s) => ({
        ...s,
        free: !s.sampleTaken && !taken.has(s.id),
      })),
      zones: null,
    };
  }
  return {
    seats: null,
    zones: e.zones!.map((z) => ({
      zone: z,
      left: Math.max(0, zoneSampleLeft(e, si, z) - sold.filter((x) => x === z[0]).length),
    })),
  };
}

const sessionOf = (e: EventItem, n: number | undefined) => {
  const si = (n ?? 1) - 1;
  if (!Number.isInteger(si) || si < 0 || si >= e.ses.length) throw new ApiError(422, 'bad_session', `This event has sessions 1 to ${e.ses.length}.`);
  return si;
};

/** One session with every seat (or area) and whether it is free. */
export async function eventSession(db: Db, id: string, session: number | undefined, now = new Date()) {
  const e = eventById(id);
  if (!e) throw notFound('event');
  const si = sessionOf(e, session);
  const a = await availability(db, e, si, now);
  return {
    event: eventView(e, now),
    session: eventView(e, now).sessions[si],
    seats:
      a.seats?.map((s) => ({
        id: s.id,
        label: `${seatLabel(s)}, ${s.price} AZN`,
        part: s.partName,
        row: s.row,
        seat: s.num,
        band: s.band,
        price: s.price,
        free: s.free,
      })) ?? null,
    areas:
      a.zones?.map(({ zone, left }) => ({
        id: zone[0],
        name: zone[1],
        what: zone[2],
        price: zone[3],
        left,
      })) ?? null,
    freeCount: a.seats ? a.seats.filter((s) => s.free).length : a.zones!.reduce((n, z) => n + z.left, 0),
  };
}

/* ---------- ordering ---------- */

export const EventOrderInput = z
  .object({
    event: z.string().min(1).max(60),
    /** Which date, counted from 1 as listed. */
    session: z.number().int().min(1).max(50),
    /** The date the person saw for that session (YYYY-MM-DD). The sample programme rolls at midnight in Baku, so a
     *  session number alone could point at another date after midnight: a different date is refused, never booked. */
    day: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    /** Numbered seats, for example ["S7-11", "S7-12"]. */
    seats: z
      .array(z.string().regex(/^[A-Z]\d{1,2}-\d{1,2}$/))
      .max(EVENT_MAX)
      .optional(),
    /** Events without numbered seats: how many tickets in each area, for example {"stand": 2}. */
    areas: z.record(z.string().max(20), z.number().int().min(0).max(EVENT_MAX)).optional(),
    /** The name and email can come now or on the details step (POST /api/v1/events/orders/{id}/details). */
    name: z.string().trim().min(2).max(80).optional(),
    email: z.string().trim().email().max(200).optional(),
    phone: z
      .string()
      .trim()
      .regex(/^\+?[0-9 ()-]{7,20}$/)
      .optional(),
    /** The total the person saw, in AZN. A different price now is refused rather than charged. */
    expectedTotal: z.number().nonnegative().optional(),
  })
  .strict();

export async function createEventOrder(db: Db, userId: string, input: z.infer<typeof EventOrderInput>, idemKey: string, now = new Date()) {
  const key = `${userId}:event:${idemKey}`;
  const [same] = await db.select().from(ticketPayment).where(eq(ticketPayment.idempotencyKey, key));
  if (same)
    return getOrder(db, userId, same.orderId, now).then((r) => ({
      ...r,
      payment: same,
    }));

  const e = eventById(input.event);
  if (!e) throw notFound('event');
  const si = sessionOf(e, input.session);
  const [day, time] = sessionsOf(e, now)[si]!;
  if (input.day && input.day !== day)
    throw new ApiError(409, 'session_moved', `Session ${input.session} is now on ${day}. Look at the dates again and choose.`, { day });
  if (sessionStart(e, si, now) <= now) throw new ApiError(422, 'not_bookable', 'This date has already started.');
  const wanted = e.hall
    ? [...new Set(input.seats ?? [])].map((s) => ({ seat: s }))
    : Object.entries(input.areas ?? {}).flatMap(([area, n]) => Array.from({ length: n }, () => ({ seat: area })));
  if (e.hall && input.areas) throw new ApiError(422, 'numbered_seats', 'This event has numbered seats: choose seats, not areas.');
  if (!e.hall && input.seats) throw new ApiError(422, 'no_numbered_seats', 'This event has no numbered seats: say how many tickets in each area.');
  if (wanted.length < 1) throw new ApiError(422, 'no_tickets', 'Choose at least one ticket.');
  if (wanted.length > EVENT_MAX) throw new ApiError(422, 'too_many_tickets', `At most ${EVENT_MAX} tickets in one order.`);

  const holdMinutes = await getSetting<number>(db, 'event.hold_minutes');
  return db.transaction(async (tx) => {
    // One lock per date, so two people cannot take the same seat or the last place in an area.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`event:${e.id}:${day}:${time}`}))`);
    const a = await availability(tx as unknown as Db, e, si, now);
    const lines = wanted.map(({ seat }) => {
      if (a.seats) {
        const s = a.seats.find((x) => x.id === seat);
        if (!s) throw new ApiError(422, 'unknown_seat', `There is no seat ${seat} in this hall.`);
        if (!s.free) throw new ApiError(409, 'seat_taken', `${seatLabel(s)} is already taken. Choose another seat.`, { seat });
        return { seat, band: s.band as string, price: s.price };
      }
      const z = a.zones!.find((x) => x.zone[0] === seat);
      if (!z) throw new ApiError(422, 'unknown_area', `This event has no area ${seat}.`);
      return { seat, band: seat, price: z.zone[3] };
    });
    if (a.zones)
      for (const z of a.zones) {
        const n = lines.filter((l) => l.seat === z.zone[0]).length;
        if (n > z.left)
          throw new ApiError(409, 'not_enough_places', z.left ? `Only ${z.left} left for ${z.zone[1]}.` : `${z.zone[1]} is sold out.`, {
            area: z.zone[0],
            left: z.left,
          });
      }
    const total = lines.reduce((s, l) => s + l.price, 0);
    if (input.expectedTotal !== undefined && Math.round(input.expectedTotal * 100) !== Math.round(total * 100))
      throw new ApiError(409, 'price_changed', `The price is now ${total} AZN.`, { total });

    const dueAt = new Date(now.getTime() + holdMinutes * 60_000);
    const seller = sellerById(EVENT_SELLER);
    const hold = await seller.hold(
      tx as unknown as Db,
      [
        {
          placeId: e.id,
          day,
          slot: time,
          people: lines.length,
          quantities: {},
          seats: lines.map((l) => l.seat),
        },
      ],
      dueAt,
      now,
    );
    const id = newId();
    const totalMinor = Math.round(total * 100);
    const [o] = await tx
      .insert(ticketOrder)
      .values({
        id,
        ref: newRef('FT'),
        customerId: userId,
        totalMinor,
        currency: 'AZN',
        guestName: input.name ?? '',
        guestEmail: input.email?.toLowerCase() ?? null,
        guestPhone: input.phone,
        status: 'awaiting_payment',
        dueAt,
      })
      .returning();
    const cancelUntil = eventCancelUntil(e, si, now);
    const items = [];
    for (const l of lines) {
      const [row] = await tx
        .insert(ticketItem)
        .values({
          id: newId(),
          orderId: id,
          placeId: e.id,
          day,
          slot: time,
          quantities: { [l.band]: 1 },
          people: 1,
          priceMinor: Math.round(l.price * 100),
          freeCancelUntil: null,
          seller: EVENT_SELLER,
          sellerHold: hold,
          kind: 'event',
          seat: l.seat,
          cancelUntil,
          refundPct: e.cancelRule?.refundPct ?? null,
        })
        .returning();
      items.push(row!);
    }
    await record(tx, 'ticket_order', id, 'order.created', actor(userId), {
      totalMinor,
      currency: 'AZN',
      event: e.id,
      day,
      time,
      seats: lines.map((l) => l.seat),
    });
    await record(tx, 'ticket_order', id, 'seller.held', 'system', {
      seller: EVENT_SELLER,
      hold,
      until: dueAt.toISOString(),
    });
    const pid = newId();
    const [p] = await tx
      .insert(ticketPayment)
      .values({
        id: pid,
        orderId: id,
        gateway: 'sandbox',
        amountMinor: totalMinor,
        currency: 'AZN',
        idempotencyKey: key,
        status: 'pending',
      })
      .returning();
    await record(tx, 'ticket_payment', pid, 'payment.started', actor(userId), {
      amountMinor: totalMinor,
    });
    return { order: orderView(o!, items), payment: p! };
  });
}

export const DetailsInput = z
  .object({
    name: z.string().trim().min(2).max(80),
    email: z.string().trim().email().max(200),
    phone: z
      .string()
      .trim()
      .regex(/^\+?[0-9 ()-]{7,20}$/)
      .optional(),
  })
  .strict();

/** The details step: who the tickets are for. Only while the seats are kept and nothing is paid. */
export async function setEventOrderDetails(db: Db, userId: string, id: string, input: z.infer<typeof DetailsInput>, now = new Date()) {
  await getOrder(db, userId, id, now); // 404 for anyone else; ends an order whose time ran out
  return db.transaction(async (tx) => {
    const [o] = await tx
      .select()
      .from(ticketOrder)
      .where(and(eq(ticketOrder.id, id), eq(ticketOrder.customerId, userId)))
      .for('update');
    if (!o) throw notFound('order');
    if (o.status !== 'awaiting_payment' || o.dueAt <= now)
      throw new ApiError(409, 'seats_not_kept', 'The time to pay ran out and the seats went back on sale. Choose again.');
    const [no] = await tx
      .update(ticketOrder)
      .set({
        guestName: input.name,
        guestEmail: input.email.toLowerCase(),
        guestPhone: input.phone ?? null,
      })
      .where(eq(ticketOrder.id, o.id))
      .returning();
    await record(tx, 'ticket_order', o.id, 'order.details', actor(userId));
    const items = await tx.select().from(ticketItem).where(eq(ticketItem.orderId, o.id));
    return { order: orderView(no!, items) };
  });
}
