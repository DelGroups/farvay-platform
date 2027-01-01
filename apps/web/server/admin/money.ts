import { and, desc, eq, gte, inArray } from 'drizzle-orm';
import type { Db } from '../db';
import { booking, event, hotelBooking, hotelPayment, payment, ticketOrder, ticketPayment, user } from '../db/schema';

/**
 * Money in and out, read only, for owners and the money team (ADR 0010): every card payment of the last 30 days
 * (rides, hotels, tickets) and every refund. Payouts to partners and Ride2Room's share are not here: they need the payment
 * provider and the business rules, which Del decides.
 */

const SINCE_DAYS = 30;
const MAX_ROWS = 300;
const az = (minor: number) => Math.round(minor) / 100;
const who = (name: string | null | undefined, fallback?: string | null) => (fallback && fallback.trim()) || (name && name.trim()) || 'Guest';

type Row = {
  id: string;
  service: 'transfer' | 'hotel' | 'ticket';
  ref: string;
  traveller: string;
  at: Date;
  amount: number;
  kind: string;
  status: string;
  refunded: number;
};

/** Why money went back, from the refund's own event. */
const WHY: Record<string, string> = {
  too_late: 'Paid after the time to pay ran out',
  hold_expired: 'Paid after the hold ran out',
  paid_after_order_ended: 'Paid after the booking had ended',
  paid_after_booking_ended: 'Paid after the booking had ended',
  booking_cancelled: 'Paid after the booking was cancelled',
};

export async function moneyMoves(db: Db) {
  const since = new Date(Date.now() - SINCE_DAYS * 86400000);

  const rides = await db
    .select({ p: payment, b: { ref: booking.ref, passengerName: booking.passengerName }, u: { name: user.name, demo: user.demo } })
    .from(payment)
    .innerJoin(booking, eq(booking.id, payment.bookingId))
    .leftJoin(user, eq(user.id, booking.customerId))
    .where(gte(payment.createdAt, since))
    .orderBy(desc(payment.createdAt))
    .limit(MAX_ROWS);
  const stays = await db
    .select({ p: hotelPayment, b: { ref: hotelBooking.ref, guestName: hotelBooking.guestName } })
    .from(hotelPayment)
    .innerJoin(hotelBooking, eq(hotelBooking.id, hotelPayment.bookingId))
    .where(gte(hotelPayment.createdAt, since))
    .orderBy(desc(hotelPayment.createdAt))
    .limit(MAX_ROWS);
  const tickets = await db
    .select({ p: ticketPayment, o: { ref: ticketOrder.ref, guestName: ticketOrder.guestName } })
    .from(ticketPayment)
    .innerJoin(ticketOrder, eq(ticketOrder.id, ticketPayment.orderId))
    .where(gte(ticketPayment.createdAt, since))
    .orderBy(desc(ticketPayment.createdAt))
    .limit(MAX_ROWS);

  const rows: Row[] = [
    ...rides.map(({ p, b, u }): Row => ({
      id: p.id,
      service: 'transfer',
      ref: b.ref,
      traveller: u?.demo ? `${u.name} (demo)` : who(u?.name, b.passengerName),
      at: p.createdAt,
      amount: az(p.amountMinor),
      kind: 'charge',
      status: p.status === 'succeeded' ? 'captured' : p.status,
      refunded: p.status === 'refunded' ? az(p.amountMinor) : 0,
    })),
    ...stays.map(({ p, b }): Row => ({
      id: p.id,
      service: 'hotel',
      ref: b.ref,
      traveller: who(b.guestName),
      at: p.createdAt,
      amount: az(p.amountMinor),
      kind: p.kind,
      status: p.status,
      refunded: az(p.refundedMinor),
    })),
    ...tickets.map(({ p, o }): Row => ({
      id: p.id,
      service: 'ticket',
      ref: o.ref,
      traveller: who(o.guestName),
      at: p.createdAt,
      amount: az(p.amountMinor),
      kind: 'charge',
      status: p.status,
      refunded: az(p.refundedMinor),
    })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime());

  const back = rows.filter((r) => r.refunded > 0);
  const reasons = back.length
    ? await db
        .select({ entityId: event.entityId, data: event.data, at: event.at })
        .from(event)
        .where(
          and(
            inArray(event.entity, ['payment', 'hotel_payment', 'ticket_payment']),
            eq(event.type, 'payment.refunded'),
            inArray(
              event.entityId,
              back.map((r) => r.id),
            ),
          ),
        )
    : [];

  return {
    sample: false,
    since: since.toISOString(),
    payments: rows.slice(0, MAX_ROWS).map((r) => ({
      service: r.service,
      ref: r.ref,
      traveller: r.traveller,
      at: r.at.toISOString(),
      amount: r.kind === 'card_check' ? 0 : r.amount,
      kind: r.kind,
      status: r.status,
    })),
    refunds: back.slice(0, MAX_ROWS).map((r) => {
      const e = reasons.find((x) => x.entityId === r.id);
      const data = e?.data as { reason?: string; amountMinor?: number } | null;
      const reason = data?.reason;
      // Transfer payments keep no refunded amount on the row; the refund's event holds what really went back.
      const back = r.service === 'transfer' && typeof data?.amountMinor === 'number' ? az(data.amountMinor) : r.refunded;
      return {
        service: r.service,
        ref: r.ref,
        traveller: r.traveller,
        at: (e?.at ?? r.at).toISOString(),
        amount: back,
        why: reason ? (WHY[reason] ?? reason) : 'Cancelled by the traveller, by the rule',
      };
    }),
  };
}
