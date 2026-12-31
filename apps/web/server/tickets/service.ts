import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import {
  COMBOS,
  KINDS,
  PLACES,
  bakuToday,
  closedReason,
  comboById,
  freeCancelUntil,
  cancelRule,
  comboCancelUntil,
  hoursOn,
  itemPrice,
  placeById,
  sampleSeats,
  type Place,
} from '@/lib/tickets';
import type { Db } from '../db';
import { ticketItem, ticketOrder, ticketPayment } from '../db/schema';
import { ApiError, notFound } from '../errors';
import { record } from '../events';
import { newId, newRef } from '../ids';
import { getSetting } from '../settings';

/*
 * Fixed-price tickets (ADR 0011). Booked at once at the published price, paid on the payment provider's page.
 * The catalogue is the approved page's sample; the boat's seats are the page's sample numbers minus what Ride2Room sold.
 */

const actor = (userId: string) => `user:${userId}`;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/* ---------- catalogue ---------- */

function placeView(p: Place) {
  return {
    id: p.id,
    name: p.name,
    kind: { id: p.kind, name: KINDS[p.kind] ?? p.kind },
    where: p.where,
    duration: p.minutes,
    hours: p.hours,
    slots: p.slots ?? null,
    types: p.types.map((t) => ({ id: t.id, name: t.name, who: t.who, price: t.price, minAge: t.minAge })),
    combos: COMBOS.filter((c) => c.places.includes(p.id)).map((c) => ({ id: c.id, name: c.name, price: c.price, save: c.save, places: c.places })),
    currency: 'AZN',
    cancelRule: cancelRule(p),
    links: { self: `/api/v1/tickets/${p.id}`, page: `/baku/tickets#ticket-${p.id}` },
  };
}

export function listPlaces() {
  return { places: PLACES.map(placeView), currency: 'AZN', sample: true };
}

/** Sold tickets (people) for a boat departure, paid or still waiting for payment. */
async function soldFor(db: Db, placeId: string, day: string, slot: string, now = new Date()) {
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

export async function placeOnDay(db: Db, id: string, day: string | null, now = new Date()) {
  const p = placeById(id);
  if (!p) throw notFound('place');
  const d = day ?? bakuToday(now);
  if (!DAY.test(d)) throw new ApiError(422, 'bad_day', 'Give the day as YYYY-MM-DD.');
  const h = hoursOn(p, d);
  const slots = p.slots
    ? await Promise.all(
        p.slots.map(async (t) => {
          const left = Math.max(0, sampleSeats(d, t) - (await soldFor(db, p.id, d, t, now)));
          return { time: t, seatsLeft: left, bookable: left > 0 && closedReason(p, d, t, now) === null };
        }),
      )
    : null;
  return {
    place: placeView(p),
    day: d,
    open: h ? { from: h[0], to: h[1] } : null,
    bookable: p.slots ? slots!.some((s) => s.bookable) : closedReason(p, d, undefined, now) === null,
    why: p.slots ? (slots!.some((s) => s.bookable) ? null : h ? 'No seats or times left on this day.' : closedReason(p, d, p.slots[0], now)) : closedReason(p, d, undefined, now),
    slots,
    freeCancelUntil: freeCancelUntil(p, d, now),
  };
}

/* ---------- ordering ---------- */

const Item = z
  .object({
    place: z.string().min(1).max(60),
    day: z.string().regex(DAY),
    slot: z
      .string()
      .regex(/^\d{2}:\d{2}$/)
      .optional(),
    combo: z.string().max(30).optional(),
    /** How many tickets of each type, for example {"adult": 2, "child": 1}. */
    quantities: z.record(z.string(), z.number().int().min(0).max(30)),
  })
  .strict();

export const OrderInput = z
  .object({
    items: z.array(Item).min(1).max(10),
    name: z.string().trim().min(2).max(80),
    email: z.string().trim().email().max(200),
    phone: z
      .string()
      .trim()
      .regex(/^\+?[0-9 ()-]{7,20}$/)
      .optional(),
    /** The total the person saw, in AZN. A different price now is refused rather than charged. */
    expectedTotal: z.number().nonnegative().optional(),
  })
  .strict();

export function orderView(o: typeof ticketOrder.$inferSelect, items: (typeof ticketItem.$inferSelect)[]) {
  return {
    id: o.id,
    ref: o.ref,
    status: o.status,
    total: o.totalMinor / 100,
    currency: o.currency,
    name: o.guestName,
    email: o.guestEmail,
    payBy: o.status === 'awaiting_payment' ? o.dueAt : null,
    tickets: items.map((i) => {
      const p = placeById(i.placeId);
      const c = i.comboId ? comboById(i.comboId) : undefined;
      return {
        id: i.id,
        place: { id: i.placeId, name: c ? c.name : (p?.name ?? i.placeId) },
        places: c ? c.places : [i.placeId],
        day: i.day,
        time: i.slot,
        quantities: i.quantities,
        people: i.people,
        price: i.priceMinor / 100,
        /** Shown at the door. Only once paid. */
        code: o.status === 'paid' ? i.code : null,
        freeCancelUntil: i.freeCancelUntil,
      };
    }),
    links: { self: `/api/v1/tickets/orders/${o.id}`, cancel: `/api/v1/tickets/orders/${o.id}/cancel` },
  };
}

/** A short code for the door: easy to read aloud, no 0/O or 1/I. */
function doorCode() {
  return newRef('T').slice(2);
}

export async function createOrder(db: Db, userId: string, input: z.infer<typeof OrderInput>, idemKey: string, now = new Date()) {
  const key = `${userId}:ticket:${idemKey}`;
  const [same] = await db.select().from(ticketPayment).where(eq(ticketPayment.idempotencyKey, key));
  if (same) return getOrder(db, userId, same.orderId, now).then((r) => ({ ...r, payment: same }));

  const lines = input.items.map((it) => {
    const p = placeById(it.place);
    if (!p) throw notFound('place');
    const combo = it.combo ? comboById(it.combo) : undefined;
    if (it.combo && (!combo || !combo.places.includes(p.id)))
      throw new ApiError(422, 'combo_not_for_place', 'This combo ticket does not include that place.');
    // A combo ticket is good for 72 hours from the first gate: the day is checked for the place it was bought at.
    const why = closedReason(p, it.day, it.slot, now);
    if (why) throw new ApiError(422, 'not_bookable', why, { place: p.id, day: it.day });
    const unknown = Object.keys(it.quantities).filter((t) => !p.types.some((x) => x.id === t));
    if (unknown.length) throw new ApiError(422, 'unknown_ticket_type', `${p.name} has no ticket type ${unknown.join(', ')}.`);
    const people = Object.values(it.quantities).reduce((a, b) => a + b, 0);
    if (people < 1) throw new ApiError(422, 'no_tickets', 'Choose at least one ticket.');
    // Children under the paying age come with someone who pays.
    const paying = p.types.filter((t) => t.price > 0).reduce((s, t) => s + (it.quantities[t.id] ?? 0), 0);
    if (paying < 1) throw new ApiError(422, 'needs_paying_ticket', 'A small child comes with someone who has a ticket.');
    return { it, p, combo, people, price: itemPrice(p, it.quantities, combo) };
  });
  const total = lines.reduce((s, l) => s + l.price, 0);
  if (input.expectedTotal !== undefined && Math.round(input.expectedTotal * 100) !== Math.round(total * 100))
    throw new ApiError(409, 'price_changed', `The price is now ${total} AZN.`, { total });
  if (input.items.some((i) => placeById(i.place)?.slots) && !input.phone)
    throw new ApiError(422, 'phone_needed', 'Give a phone number for the boat: we call only if the wind stops it.');

  const payMinutes = await getSetting<number>(db, 'ticket.pay_minutes');
  return db.transaction(async (tx) => {
    // The boat: seats are checked under a lock, so two people cannot take the last seat.
    for (const l of lines.filter((x) => x.p.slots)) {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`ticket:${l.p.id}:${l.it.day}:${l.it.slot}`}))`);
      const left = sampleSeats(l.it.day, l.it.slot!) - (await soldFor(tx as unknown as Db, l.p.id, l.it.day, l.it.slot!, now));
      if (left < l.people) throw new ApiError(409, 'not_enough_seats', left > 0 ? `Only ${left} seats are left at ${l.it.slot}.` : `The ${l.it.slot} boat is full.`, { left: Math.max(0, left) });
    }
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
        guestName: input.name,
        guestEmail: input.email.toLowerCase(),
        guestPhone: input.phone,
        status: 'awaiting_payment',
        dueAt: new Date(now.getTime() + payMinutes * 60_000),
      })
      .returning();
    const items = [];
    for (const l of lines) {
      const [row] = await tx
        .insert(ticketItem)
        .values({
          id: newId(),
          orderId: id,
          placeId: l.p.id,
          comboId: l.combo?.id,
          day: l.it.day,
          slot: l.it.slot,
          quantities: l.it.quantities,
          people: l.people,
          priceMinor: Math.round(l.price * 100),
          freeCancelUntil: l.combo ? comboCancelUntil(l.combo, l.it.day, now) : freeCancelUntil(l.p, l.it.day, now),
        })
        .returning();
      items.push(row!);
    }
    await record(tx, 'ticket_order', id, 'order.created', actor(userId), { totalMinor, currency: 'AZN', items: lines.length });
    const pid = newId();
    const [p] = await tx
      .insert(ticketPayment)
      .values({ id: pid, orderId: id, gateway: 'sandbox', amountMinor: totalMinor, currency: 'AZN', idempotencyKey: key, status: 'pending' })
      .returning();
    await record(tx, 'ticket_payment', pid, 'payment.started', actor(userId), { amountMinor: totalMinor });
    return { order: orderView(o!, items), payment: p! };
  });
}

/** An unpaid order ends when its time to pay runs out; its seats go back. */
async function refresh(db: Db, o: typeof ticketOrder.$inferSelect, now = new Date()) {
  if (o.status !== 'awaiting_payment' || o.dueAt > now) return o;
  return db.transaction(async (tx) => {
    await tx.select({ id: ticketOrder.id }).from(ticketOrder).where(eq(ticketOrder.id, o.id)).for('update');
    const [no] = await tx
      .update(ticketOrder)
      .set({ status: 'expired' })
      .where(and(eq(ticketOrder.id, o.id), eq(ticketOrder.status, 'awaiting_payment')))
      .returning();
    if (!no) return (await tx.select().from(ticketOrder).where(eq(ticketOrder.id, o.id)))[0]!;
    await record(tx, 'ticket_order', o.id, 'order.expired', 'system');
    const open = await tx
      .select()
      .from(ticketPayment)
      .where(and(eq(ticketPayment.orderId, o.id), eq(ticketPayment.status, 'pending')));
    for (const p of open) {
      await tx.update(ticketPayment).set({ status: 'voided' }).where(eq(ticketPayment.id, p.id));
      await record(tx, 'ticket_payment', p.id, 'payment.voided', 'system', { reason: 'expired' });
    }
    return no;
  });
}

async function ownOrder(db: Db, userId: string, id: string, now = new Date()) {
  const [o] = await db
    .select()
    .from(ticketOrder)
    .where(and(eq(ticketOrder.id, id), eq(ticketOrder.customerId, userId)));
  if (!o) throw notFound('order');
  return refresh(db, o, now);
}

const itemsOf = (db: Db, orderId: string) => db.select().from(ticketItem).where(eq(ticketItem.orderId, orderId));

export async function getOrder(db: Db, userId: string, id: string, now = new Date()) {
  const o = await ownOrder(db, userId, id, now);
  return { order: orderView(o, await itemsOf(db, o.id)) };
}

export async function listOrders(db: Db, userId: string, now = new Date()) {
  const rows = await db.select().from(ticketOrder).where(eq(ticketOrder.customerId, userId)).orderBy(desc(ticketOrder.createdAt)).limit(100);
  const out = [];
  for (const r of rows) {
    const o = await refresh(db, r, now);
    out.push(orderView(o, await itemsOf(db, o.id)));
  }
  return { orders: out };
}

/* ---------- payment ---------- */

export async function getTicketPaymentForCheckout(db: Db, paymentId: string) {
  const [row] = await db
    .select({ p: ticketPayment, o: ticketOrder })
    .from(ticketPayment)
    .innerJoin(ticketOrder, eq(ticketPayment.orderId, ticketOrder.id))
    .where(eq(ticketPayment.id, paymentId));
  return row ?? null;
}

/** What the gateway says after the card step. Paid: the tickets get their door codes. */
export async function settleTicketPayment(db: Db, paymentId: string, outcome: 'succeeded' | 'failed', now = new Date()) {
  return db.transaction(async (tx) => {
    const [p0] = await tx.select().from(ticketPayment).where(eq(ticketPayment.id, paymentId));
    if (!p0) throw notFound('payment');
    // The order row is locked first, the same order as cancelling, so the two cannot cross.
    const [o] = await tx.select().from(ticketOrder).where(eq(ticketOrder.id, p0.orderId)).for('update');
    const [p] = await tx.select().from(ticketPayment).where(eq(ticketPayment.id, paymentId)).for('update');
    if (!o || !p) return p ?? p0;
    if (p.status === 'voided' && outcome === 'succeeded') {
      // The order ended (expired or cancelled) and the gateway still took the money: it goes straight back.
      const [np] = await tx
        .update(ticketPayment)
        .set({ status: 'refunded', refundedMinor: p.amountMinor })
        .where(and(eq(ticketPayment.id, p.id), eq(ticketPayment.status, 'voided')))
        .returning();
      await record(tx, 'ticket_payment', p.id, 'payment.refunded', 'system', { reason: 'paid_after_order_ended', amountMinor: p.amountMinor });
      return np!;
    }
    if (p.status !== 'pending') return p; // repeated notice: same answer
    if (outcome === 'failed') {
      const [np] = await tx
        .update(ticketPayment)
        .set({ status: 'failed' })
        .where(and(eq(ticketPayment.id, p.id), eq(ticketPayment.status, 'pending')))
        .returning();
      await record(tx, 'ticket_payment', p.id, 'payment.failed', 'gateway:sandbox');
      return np!;
    }
    if (o.status !== 'awaiting_payment' || o.dueAt <= now) {
      // Paid too late, or the order ended meanwhile: the money goes straight back.
      const [np] = await tx
        .update(ticketPayment)
        .set({ status: 'refunded', refundedMinor: p.amountMinor })
        .where(and(eq(ticketPayment.id, p.id), eq(ticketPayment.status, 'pending')))
        .returning();
      await record(tx, 'ticket_payment', p.id, 'payment.refunded', 'system', { reason: 'too_late', amountMinor: p.amountMinor });
      return np!;
    }
    const [np] = await tx
      .update(ticketPayment)
      .set({ status: 'captured' })
      .where(and(eq(ticketPayment.id, p.id), eq(ticketPayment.status, 'pending')))
      .returning();
    await record(tx, 'ticket_payment', p.id, 'payment.captured', 'gateway:sandbox', { amountMinor: p.amountMinor });
    await tx
      .update(ticketOrder)
      .set({ status: 'paid' })
      .where(and(eq(ticketOrder.id, o.id), eq(ticketOrder.status, 'awaiting_payment')));
    for (const i of await tx.select().from(ticketItem).where(eq(ticketItem.orderId, o.id))) {
      // Unique among the place's tickets, so the door check finds exactly one.
      let code = doorCode();
      for (let n = 0; n < 5; n++) {
        const [taken] = await tx.select({ id: ticketItem.id }).from(ticketItem).where(and(eq(ticketItem.placeId, i.placeId), eq(ticketItem.code, code)));
        if (!taken) break;
        code = doorCode();
      }
      await tx.update(ticketItem).set({ code }).where(eq(ticketItem.id, i.id));
    }
    await record(tx, 'ticket_order', o.id, 'order.paid', 'system', { paymentId: p.id });
    return np!;
  });
}

/* ---------- cancelling ---------- */

/** The whole order, free while every ticket in it is still within its own rule (kept on the ticket when it was bought). */
export async function cancelOrder(db: Db, userId: string, id: string, now = new Date()) {
  await ownOrder(db, userId, id, now); // 404 for anyone else; ends an unpaid order whose time ran out
  return db.transaction(async (tx) => {
    // Everything is decided under the order's row lock, so a payment arriving now waits and then sees the cancel.
    const [o] = await tx
      .select()
      .from(ticketOrder)
      .where(and(eq(ticketOrder.id, id), eq(ticketOrder.customerId, userId)))
      .for('update');
    if (!o) throw notFound('order');
    const items = await tx.select().from(ticketItem).where(eq(ticketItem.orderId, o.id));
    if (o.status === 'cancelled') return { order: orderView(o, items), refund: 0 };
    if (!['awaiting_payment', 'paid'].includes(o.status)) throw new ApiError(409, 'cannot_cancel', `A ${o.status} order cannot be cancelled.`);
    const today = bakuToday(now);
    if (items.some((i) => i.usedAt)) throw new ApiError(409, 'ticket_used', 'A ticket in this order was already used at the door.');
    if (o.status === 'paid' && items.some((i) => i.freeCancelUntil === null || i.freeCancelUntil < today))
      throw new ApiError(409, 'too_late_to_cancel', 'At least one ticket in this order is past its own free cancellation day.');
    const [no] = await tx
      .update(ticketOrder)
      .set({ status: 'cancelled' })
      .where(and(eq(ticketOrder.id, o.id), eq(ticketOrder.status, o.status)))
      .returning();
    let refund = 0;
    for (const p of await tx
      .select()
      .from(ticketPayment)
      .where(and(eq(ticketPayment.orderId, o.id), inArray(ticketPayment.status, ['pending', 'captured'])))
      .for('update')) {
      if (p.status === 'captured') {
        refund += p.amountMinor;
        await tx.update(ticketPayment).set({ status: 'refunded', refundedMinor: p.amountMinor }).where(eq(ticketPayment.id, p.id));
        await record(tx, 'ticket_payment', p.id, 'payment.refunded', 'system', { amountMinor: p.amountMinor });
      } else {
        await tx.update(ticketPayment).set({ status: 'voided' }).where(eq(ticketPayment.id, p.id));
        await record(tx, 'ticket_payment', p.id, 'payment.voided', 'system', { amountMinor: p.amountMinor });
      }
    }
    await record(tx, 'ticket_order', o.id, 'order.cancelled', actor(userId), { refundMinor: refund });
    return { order: orderView(no!, items), refund: refund / 100 };
  });
}
