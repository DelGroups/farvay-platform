import { and, eq } from 'drizzle-orm';
import type { Db } from '../db';
import { booking, offer, payment, transferRequest } from '../db/schema';
import { ApiError, notFound } from '../errors';
import { record } from '../events';
import { newId } from '../ids';
import { markWayTaken } from '../way';

/**
 * Payments behind one interface (ADR 0002). Only the sandbox gateway exists until Del names the real one.
 * The customer always pays on the gateway's own page (`continueUrl`); card data never reaches Ride2Room.
 */
export interface Gateway {
  name: string;
  /** Where the customer (or the agent's owner) goes to pay. */
  checkoutUrl(paymentId: string): string;
}

export const sandbox: Gateway = {
  name: 'sandbox',
  checkoutUrl: (id) => `/pay/sandbox/${id}`,
};

export function gateway(): Gateway {
  return sandbox;
}

/** Starts paying a held booking. The same idempotency key always returns the same payment. */
export async function startPayment(db: Db, userId: string, bookingId: string, idempotencyKey: string, now = new Date()) {
  const [b] = await db
    .select()
    .from(booking)
    .where(and(eq(booking.id, bookingId), eq(booking.customerId, userId)));
  if (!b) throw notFound('booking');
  const key = `${userId}:${idempotencyKey}`;
  const [same] = await db.select().from(payment).where(eq(payment.idempotencyKey, key));
  if (same) {
    if (same.bookingId !== b.id) throw new ApiError(409, 'idempotency_key_reused', 'This Idempotency-Key was used for another booking.');
    return same;
  }
  if (b.status === 'paid') throw new ApiError(409, 'already_paid', 'This booking is paid.');
  if (b.status !== 'held') throw new ApiError(409, 'booking_not_held', `This booking is ${b.status}. Take the offer again.`);
  if (b.holdUntil <= now) throw new ApiError(409, 'hold_expired', 'The 15 minutes to pay have passed. Take the offer again.');
  const g = gateway();
  const id = newId();
  const [p] = await db
    .insert(payment)
    .values({ id, bookingId: b.id, gateway: g.name, amountMinor: b.totalMinor, currency: b.currency, idempotencyKey: key, status: 'pending' })
    .returning();
  await record(db, 'payment', id, 'payment.started', `user:${userId}`, { amountMinor: b.totalMinor, currency: b.currency, gateway: g.name });
  return p!;
}

export async function getPaymentForCheckout(db: Db, paymentId: string) {
  const [row] = await db
    .select({ p: payment, b: booking })
    .from(payment)
    .innerJoin(booking, eq(payment.bookingId, booking.id))
    .where(eq(payment.id, paymentId));
  return row ?? null;
}

/**
 * What the gateway tells us after the customer paid or failed. For the sandbox this comes from its own
 * test page; a real gateway sends a signed webhook, verified in its adapter.
 */
export async function settlePayment(db: Db, paymentId: string, outcome: 'succeeded' | 'failed', now = new Date()) {
  return db.transaction(async (tx) => {
    const [p0] = await tx.select().from(payment).where(eq(payment.id, paymentId));
    if (!p0) throw notFound('payment');
    // The booking row is locked first, as cancelling does, so the two cannot cross.
    const [b] = await tx.select().from(booking).where(eq(booking.id, p0.bookingId)).for('update');
    const [p] = await tx.select().from(payment).where(eq(payment.id, paymentId)).for('update');
    if (!p || !b) return p ?? p0;
    if (p.status === 'voided' && outcome === 'succeeded') {
      // The hold was cancelled and the gateway still took the money: it goes straight back.
      const [np] = await tx.update(payment).set({ status: 'refunded' }).where(and(eq(payment.id, p.id), eq(payment.status, 'voided'))).returning();
      await record(tx, 'payment', p.id, 'payment.refunded', 'system', { reason: 'paid_after_booking_ended', amountMinor: p.amountMinor });
      return np!;
    }
    if (p.status !== 'pending') return p; // gateways repeat notifications: answer the same
    if (outcome === 'succeeded' && (b.status !== 'held' || b.holdUntil <= now)) {
      // Paid too late, or the booking was cancelled meanwhile: the money goes straight back.
      const [np] = await tx.update(payment).set({ status: 'refunded' }).where(and(eq(payment.id, p.id), eq(payment.status, 'pending'))).returning();
      await record(tx, 'payment', p.id, 'payment.refunded', 'system', { reason: b.status === 'held' ? 'hold_expired' : `booking_${b.status}`, amountMinor: p.amountMinor });
      return np!;
    }
    const [np] = await tx.update(payment).set({ status: outcome }).where(and(eq(payment.id, p.id), eq(payment.status, 'pending'))).returning();
    await record(tx, 'payment', p.id, `payment.${outcome}`, `gateway:${p.gateway}`, { amountMinor: p.amountMinor });
    if (outcome === 'succeeded') {
      await tx
        .update(booking)
        .set({ status: 'paid' })
        .where(and(eq(booking.id, b.id), eq(booking.status, 'held')));
      await record(tx, 'booking', b.id, 'booking.paid', `gateway:${p.gateway}`, { paymentId: p.id });
      await tx.update(offer).set({ status: 'taken' }).where(eq(offer.id, b.offerId));
      await record(tx, 'offer', b.offerId, 'offer.taken', 'system', { bookingId: b.id });
      await markWayTaken(tx as unknown as Db, b.offerId);
      await tx.update(transferRequest).set({ status: 'booked' }).where(eq(transferRequest.id, b.requestId));
      await record(tx, 'request', b.requestId, 'request.booked', 'system', { bookingId: b.id });
    }
    return np!;
  });
}
