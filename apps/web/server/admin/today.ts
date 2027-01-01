import { and, asc, eq, gte, inArray, lte, notExists, notInArray, sql } from 'drizzle-orm';
import type { Db } from '../db';
import {
  assistantUse,
  booking,
  hotelBooking,
  hotelPayment,
  offer,
  payment,
  ride,
  supportCase,
  ticketOrder,
  ticketPayment,
  tourBooking,
  tourPayment,
  transferRequest,
  user,
} from '../db/schema';
import { WHY_TEXT } from '../support/service';
import type { Role } from './access';

/**
 * The team's "Today" page (ADR 0051), from the bookings, payments and cases themselves. Days are Baku days.
 * Money is only for owners and the money team. The made-up travellers of the demo activity are left out, as in reports.
 */

const bakuDay = (t: Date) => new Date(t.getTime() + 4 * 36e5).toISOString().slice(0, 10);
const startOfBakuDay = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - 4 * 36e5);
const DAYS = 14;
/** Payment states where the money was taken (a refund may have followed). */
const TAKEN = ['captured', 'partly_refunded', 'refunded'];

export async function today(db: Db, role: Role, now = new Date()) {
  const day = bakuDay(now);
  const since = startOfBakuDay(day);
  const from = new Date(since.getTime() - (DAYS - 1) * 864e5);
  const demo = (await db.select({ id: user.id }).from(user).where(eq(user.demo, true))).map((u) => u.id);
  const real = (
    col: typeof booking.customerId | typeof transferRequest.customerId | typeof hotelBooking.customerId | typeof ticketOrder.customerId | typeof tourBooking.customerId,
  ) => (demo.length ? [notInArray(col, demo)] : []);

  // Bookings each day: rides paid, hotel stays confirmed, ticket orders paid, tours paid.
  const made = [
    ...(await db
      .select({ at: booking.createdAt })
      .from(booking)
      .where(and(gte(booking.createdAt, from), inArray(booking.status, ['paid', 'completed']), ...real(booking.customerId)))),
    ...(await db
      .select({ at: hotelBooking.createdAt })
      .from(hotelBooking)
      .where(and(gte(hotelBooking.createdAt, from), eq(hotelBooking.status, 'confirmed'), ...real(hotelBooking.customerId)))),
    ...(await db
      .select({ at: ticketOrder.createdAt })
      .from(ticketOrder)
      .where(and(gte(ticketOrder.createdAt, from), eq(ticketOrder.status, 'paid'), ...real(ticketOrder.customerId)))),
    ...(await db
      .select({ at: tourBooking.createdAt })
      .from(tourBooking)
      .where(and(gte(tourBooking.createdAt, from), eq(tourBooking.status, 'paid'), ...real(tourBooking.customerId)))),
  ];
  const days = Array.from({ length: DAYS }, (_, i) => bakuDay(new Date(from.getTime() + i * 864e5 + 12 * 36e5)));
  const perDay = days.map((d) => ({
    day: d,
    bookings: made.filter((m) => bakuDay(m.at) === d).length,
  }));

  // Rides under way now: a driver on the way, waiting, or with the traveller on board.
  const underWay = (
    await db
      .select({ n: sql<number>`count(*)::int` })
      .from(ride)
      .innerJoin(booking, eq(booking.id, ride.bookingId))
      .where(and(inArray(ride.step, ['on_way', 'arrived', 'on_board']), ...real(booking.customerId)))
  )[0]!.n;

  // What needs a person: urgent open cases, and requests with no offer whose pickup is within six hours.
  // Cases and requests are the support team's work: other roles get none of them (checked here, not only in the page).
  const supportWork = role === 'owner' || role === 'support';
  const urgent = !supportWork
    ? []
    : await db
        .select({ id: supportCase.id, ref: supportCase.ref, why: supportCase.why, at: supportCase.createdAt })
        .from(supportCase)
        .where(and(eq(supportCase.status, 'open'), eq(supportCase.urgent, true)))
        .orderBy(asc(supportCase.createdAt))
        .limit(10);
  const soon = !supportWork
    ? []
    : await db
        .select({ id: transferRequest.id, from: transferRequest.fromPlace, to: transferRequest.toPlace, at: transferRequest.pickupAt })
        .from(transferRequest)
        .where(
          and(
            eq(transferRequest.status, 'open'),
            gte(transferRequest.pickupAt, now),
            lte(transferRequest.pickupAt, new Date(now.getTime() + 6 * 36e5)),
            notExists(db.select({ id: offer.id }).from(offer).where(eq(offer.requestId, transferRequest.id))),
            ...real(transferRequest.customerId),
          ),
        )
        .orderBy(asc(transferRequest.pickupAt))
        .limit(10);
  const needs = [
    // The reason from the page's list only, never words a traveller typed.
    ...urgent.map((c) => ({ kind: 'case', title: `Urgent case ${c.ref}`, text: `On the day of the trip: “${WHY_TEXT[c.why] ?? 'Something else'}”. Open since ${hm(c.at)}.`, link: `ticket-${c.id}` })),
    ...soon.map((r) => ({ kind: 'request', title: `No offer yet: ${r.from} to ${r.to}`, text: `Pickup at ${hm(r.at)}. No company has offered.`, link: `request-${r.id}` })),
  ];

  // What the agents and the team did today.
  const reads = (
    await db
      .select({ n: sql<number>`coalesce(sum(${assistantUse.reads}), 0)::int` })
      .from(assistantUse)
      .where(eq(assistantUse.day, day))
  )[0]!.n;
  const cases = (
    await db
      .select({ n: sql<number>`count(*)::int` })
      .from(supportCase)
      .where(gte(supportCase.createdAt, since))
  )[0]!.n;
  const openCases = (
    await db
      .select({ n: sql<number>`count(*)::int` })
      .from(supportCase)
      .where(eq(supportCase.status, 'open'))
  )[0]!.n;

  const out = {
    day,
    bookingsToday: perDay[perDay.length - 1]!.bookings,
    underWay,
    perDay,
    needs,
    agents: { requestsRead: reads, casesOpened: cases, casesOpen: openCases },
    money: null as null | { paidToday: number; refundedToday: number },
  };
  if (role === 'owner' || role === 'money') {
    // One method for all four: what travellers paid today (gross), and what went back of it, each summed on its own.
    const rows = [
      ...(
        await db
          .select({ a: payment.amountMinor, status: payment.status })
          .from(payment)
          .innerJoin(booking, eq(booking.id, payment.bookingId))
          .where(and(gte(payment.createdAt, since), inArray(payment.status, ['succeeded', 'refunded']), ...real(booking.customerId)))
      ).map((x) => ({ a: x.a, r: x.status === 'refunded' ? x.a : 0 })),
      ...(await db
        .select({ a: hotelPayment.amountMinor, r: hotelPayment.refundedMinor })
        .from(hotelPayment)
        .where(and(gte(hotelPayment.createdAt, since), inArray(hotelPayment.status, TAKEN)))),
      ...(await db
        .select({
          a: ticketPayment.amountMinor,
          r: ticketPayment.refundedMinor,
        })
        .from(ticketPayment)
        .where(and(gte(ticketPayment.createdAt, since), inArray(ticketPayment.status, TAKEN)))),
      ...(await db
        .select({ a: tourPayment.amountMinor, r: tourPayment.refundedMinor })
        .from(tourPayment)
        .where(and(gte(tourPayment.createdAt, since), inArray(tourPayment.status, TAKEN)))),
    ];
    out.money = {
      paidToday: rows.reduce((t, x) => t + x.a, 0) / 100,
      refundedToday: rows.reduce((t, x) => t + (x.r ?? 0), 0) / 100,
    };
  }
  return out;
}

const hm = (t: Date) => new Date(t.getTime() + 4 * 36e5).toISOString().slice(11, 16);
