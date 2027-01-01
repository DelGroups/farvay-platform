import { and, asc, desc, eq, inArray, lte } from 'drizzle-orm';
import { sql } from 'drizzle-orm';
import type { Db } from '../db';
import { booking, communityProfile, event, offer, provider, shareGroup, shareIntent, shareSeat } from '../db/schema';
import { ApiError, notFound } from '../errors';
import { record } from '../events';
import { newId } from '../ids';
import { settlePayment, startPayment } from '../payments';
import { cancelBooking, createRequest, holdOffer } from '../transfers/service';
import type { Profile } from './people';
import { clockOf, FROM, groupOf, TO } from './sharing';
import { cityIso, cityMoment } from '@/lib/destinations';

/*
 * Trip sharing part 4b (ADR 0041): booking a shared car, as Del agreed (2027-01-01).
 * - Once everyone said yes, the one who opened the trip first asks our drivers: one request for the whole group, with
 *   every person and every bag, and the pick-up areas in its note (never an address).
 * - They pick an offer within 12 hours of asking (after that, anyone in the group may pick the cheapest way forward).
 * - The price is divided by seats. Each pays their own part on the gateway's page; it is first only held on the card and
 *   charged when every part is held. Nobody pays for another traveller.
 * - Whoever has not paid by the deadline (12 hours after the pick, and at the latest 24 hours before leaving) leaves the
 *   group. The others' holds are let go and they see the new price for fewer people (never more than the whole car) to
 *   pick again, or leave for free.
 * - Once booked, a seat is yours: leaving gives nothing back (unless someone takes the seat, a later step) and the
 *   others never pay more.
 */

const PICK_HOURS = 12;
const PAY_HOURS = 12;
const LAST_PAY_BEFORE_HOURS = 24;
const STUCK_MS = 5 * 60_000;

const lockTrip = (db: Db, groupId: string) => db.execute(sql`select pg_advisory_xact_lock(hashtext(${'share-trip:' + groupId}))`);

/** Baku time (UTC+4, no summer time) for a day and minutes after midnight. */
export const cityAt = (city: string, day: string, minutes: number) => cityMoment(city, day, clockOf(minutes));

/** Parts by seats, in whole manat; what is left after rounding goes to the one who opened the trip (index `opener`). */
export function partsBySeats(totalMinor: number, seats: number[], opener = 0) {
  const all = seats.reduce((a, b) => a + b, 0);
  const parts = seats.map((n) => Math.floor((totalMinor * n) / all / 100) * 100);
  parts[opener]! += totalMinor - parts.reduce((a, b) => a + b, 0);
  return parts;
}

/**
 * The one who opened the trip first asks and picks. Sample travellers (shown until real people join) never act, so in a
 * group with samples the first real traveller does it.
 */
export function openerOf<T extends { profile: { sample: boolean } }>(members: T[]): T {
  return members.find((m) => !m.profile.sample) ?? members[0]!;
}

async function groupRow(db: Db, groupId: string) {
  const [g] = await db.select().from(shareGroup).where(eq(shareGroup.id, groupId));
  if (!g) throw notFound('group');
  return g;
}

/** Lazily, on every read: a deadline to pay that has passed sends out whoever did not pay. */
export async function checkDeadline(db: Db, groupId: string, now = new Date()) {
  const g0 = await groupRow(db, groupId);
  // A booking that never finished (the server stopped halfway) is tried again after 5 minutes: bookGroup re-checks
  // everything under the lock and undoes what an earlier try left, so nobody stays stuck with a hold.
  if (g0.status === 'booking' && !g0.bookingId) {
    const [last] = await db
      .select({ at: event.at })
      .from(event)
      .where(and(eq(event.entity, 'share_group'), eq(event.entityId, groupId), inArray(event.type, ['share_group.booking', 'share_group.undo_failed'])))
      .orderBy(desc(event.at))
      .limit(1);
    if (!last || now.getTime() - last.at.getTime() > STUCK_MS) await bookGroup(db, groupId, now);
    return;
  }
  if (g0.status !== 'picked' || !g0.payBy || g0.payBy > now) return;
  await db.transaction(async (tx) => {
    await lockTrip(tx as unknown as Db, groupId);
    const [g] = await tx.select().from(shareGroup).where(eq(shareGroup.id, groupId));
    if (!g || g.status !== 'picked' || !g.payBy || g.payBy > now) return;
    const seats = await tx.select().from(shareSeat).where(and(eq(shareSeat.groupId, groupId), inArray(shareSeat.status, ['due', 'held'])));
    const late = seats.filter((s) => s.status === 'due');
    if (!late.length) return; // everyone paid: the booking goes ahead
    for (const s of late) {
      await tx.update(shareIntent).set({ groupId: null }).where(eq(shareIntent.id, s.intentId));
      await record(tx, 'share_group', groupId, 'share_group.left', 'system', { intent: s.intentId, reason: 'not_paid_in_time' });
    }
    await releaseSeats(tx as unknown as Db, groupId, 'not_paid_in_time');
    await backToAsking(tx as unknown as Db, groupId, now);
  });
}

/** Every held or due part is let go: on a real gateway the card hold is voided, nothing is taken. */
async function releaseSeats(db: Db, groupId: string, reason: string) {
  const seats = await db.select().from(shareSeat).where(and(eq(shareSeat.groupId, groupId), inArray(shareSeat.status, ['due', 'held'])));
  for (const s of seats) {
    await db.update(shareSeat).set({ status: 'released' }).where(eq(shareSeat.id, s.id));
    await record(db, 'share_seat', s.id, 'share_seat.released', 'system', { reason, amountMinor: s.amountMinor, wasHeld: s.status === 'held' });
  }
}

/** Back to choosing an offer for those left (the request's other offers stay), or the group ends with fewer than two. */
async function backToAsking(db: Db, groupId: string, now: Date) {
  const left = await db.select().from(shareIntent).where(and(eq(shareIntent.groupId, groupId), eq(shareIntent.status, 'on')));
  if (left.length < 2) {
    await db.update(shareIntent).set({ groupId: null }).where(eq(shareIntent.groupId, groupId));
    await db.update(shareGroup).set({ status: 'ended', offerId: null, payBy: null }).where(eq(shareGroup.id, groupId));
    await record(db, 'share_group', groupId, 'share_group.ended', 'system', { at: now.toISOString() });
    return;
  }
  await db.update(shareGroup).set({ status: 'asking', offerId: null, pickedAt: null, payBy: null, askedAt: now }).where(eq(shareGroup.id, groupId));
  await record(db, 'share_group', groupId, 'share_group.pick_again', 'system', { members: left.length });
}

/**
 * Called when someone leaves (or turns sharing off) while the group is choosing or paying: the parts are let go and the
 * rest pick again at the new price. After booking, the leaver's part is given up and nothing changes for the others.
 */
export async function onLeave(db: Db, groupId: string, intentId: string, now: Date) {
  const [g] = await db.select().from(shareGroup).where(eq(shareGroup.id, groupId));
  if (!g) return;
  if (g.status === 'booking') throw new ApiError(409, 'booking_now', 'Everyone paid and the car is being booked right now. Try again in a minute.');
  if (g.status === 'picked') {
    await releaseSeats(db, groupId, 'someone_left');
    await backToAsking(db, groupId, now);
  } else if (g.status === 'booked') {
    const [s] = await db.select().from(shareSeat).where(and(eq(shareSeat.groupId, groupId), eq(shareSeat.intentId, intentId), eq(shareSeat.status, 'charged')));
    if (s) {
      await db.update(shareSeat).set({ status: 'given_up' }).where(eq(shareSeat.id, s.id));
      await record(db, 'share_seat', s.id, 'share_seat.given_up', 'system', { amountMinor: s.amountMinor, refund: 0 });
    }
  }
}

/** The opener asks our drivers: one request for the whole group. */
export async function askDrivers(db: Db, me: Profile, groupId: string, now = new Date()) {
  const g = await groupOf(db, me, groupId);
  if (openerOf(g.members).intent.userId !== me.userId) throw new ApiError(403, 'opener_only', 'The one who opened this trip first asks the drivers.');
  if (g.group.status !== 'open') return { requestId: g.group.requestId };
  if (!g.car) throw new ApiError(409, 'does_not_fit', 'Everyone and every bag no longer fit one car.');
  const pickup = cityAt(g.group.city, g.group.day, g.leave.from);
  if (pickup.getTime() < now.getTime() + 2 * 3600_000) throw new ApiError(409, 'too_late', 'It is too close to leaving to ask drivers for a shared car.');
  // Samples answer only in the preview: with real payments a group with sample travellers never reaches real drivers.
  if (process.env.PAYMENTS_SANDBOX === '0' && g.members.some((m) => m.profile.sample)) throw new ApiError(409, 'sample_group', 'This group has sample travellers, shown only in the preview.');
  // Claimed first, so two quick taps never send two requests.
  const claimed = await db.transaction(async (tx) => {
    await lockTrip(tx as unknown as Db, groupId);
    return tx.update(shareGroup).set({ status: 'asking', askedAt: now }).where(and(eq(shareGroup.id, groupId), eq(shareGroup.status, 'open'))).returning({ id: shareGroup.id });
  });
  if (!claimed.length) return { requestId: (await groupRow(db, groupId)).requestId };
  const areas = [...new Set(g.members.map((m) => m.intent.area))];
  const r = await createRequest(db, me.userId, {
    city: g.group.city,
    kind: 'transfer',
    from: FROM[g.group.fromPlace] ?? g.group.fromPlace,
    to: TO[g.group.toPlace] ?? g.group.toPlace,
    pickupAt: cityIso(g.group.city, g.group.day, clockOf(g.leave.from)),
    car: g.car,
    level: 'economy',
    people: g.people,
    bags: 0,
    luggage: { cabin: g.bags.small, medium: g.bags.medium, large: g.bags.large, xl: 0, special: [] },
    childSeats: { baby: 0, toddler: 0, booster: 0 },
    needs: [],
    outsideCity: false,
    sameDriverBack: false,
    stops: [],
    mode: 'offers',
    note: `Shared trip (Lobby): ${g.members.length} parties, ${g.people} people. Pick-ups in ${areas.join(', ')}, leaving between ${clockOf(g.leave.from)} and ${clockOf(g.leave.to)}. Exact addresses come with the booking.`,
  }, now).catch(async (e: unknown) => {
    await db.update(shareGroup).set({ status: 'open', askedAt: null }).where(and(eq(shareGroup.id, groupId), eq(shareGroup.status, 'asking')));
    throw e;
  });
  await db.transaction(async (tx) => {
    await lockTrip(tx as unknown as Db, groupId);
    await tx.update(shareGroup).set({ requestId: r.id }).where(eq(shareGroup.id, groupId));
    await record(tx, 'share_group', groupId, 'share_group.asked_drivers', `user:${me.userId}`, { requestId: r.id, people: g.people, car: g.car });
    // The group now takes nobody new. Sample travellers go on in a fresh open group of their own, so the next visitor
    // can still try sharing with them (removeCommunitySamples takes every sample-share-* group away before launch).
    const samples = g.members.filter((m) => m.intent.sample);
    if (samples.length) {
      const copy = `sample-share-${newId()}`;
      await tx.insert(shareGroup).values({ id: copy, city: g.group.city, fromPlace: g.group.fromPlace, toPlace: g.group.toPlace, day: g.group.day, createdAt: now });
      for (const m of samples) await tx.insert(shareIntent).values({ ...m.intent, id: `sample-share-${newId()}`, groupId: copy });
      await record(tx, 'share_group', copy, 'share_group.sample_copy', 'system', { from: groupId });
    }
  });
  return { requestId: r.id };
}

/** The offers for the group's request, each with every member's part. Members only. */
export async function groupOffers(db: Db, me: Profile, groupId: string, now = new Date()) {
  const g = await groupOf(db, me, groupId);
  if (!g.group.requestId) return [];
  const rows = await db
    .select({ o: offer, p: provider })
    .from(offer)
    .innerJoin(provider, eq(offer.providerId, provider.id))
    .where(and(eq(offer.requestId, g.group.requestId), lte(offer.visibleAt, now)))
    .orderBy(asc(offer.totalMinor));
  const seats = g.members.map((m) => m.intent.people);
  const mine = g.members.findIndex((m) => m.intent.userId === me.userId);
  const op = g.members.indexOf(openerOf(g.members));
  return rows
    .filter(({ o }) => o.status === 'active' && o.expiresAt > now)
    .map(({ o, p }) => ({ offer: o, provider: p, yourPartMinor: partsBySeats(o.totalMinor, seats, op)[mine]! }));
}

/** The opener picks one offer (anyone in the group after 12 hours): every member's part is worked out by seats. */
export async function pickOffer(db: Db, me: Profile, groupId: string, offerId: string, now = new Date()) {
  const g = await groupOf(db, me, groupId);
  const opener = openerOf(g.members).intent.userId === me.userId;
  if (!opener && (!g.group.askedAt || now.getTime() - g.group.askedAt.getTime() < PICK_HOURS * 3600_000))
    throw new ApiError(403, 'opener_picks', `The one who opened this trip picks the offer within ${PICK_HOURS} hours of asking.`);
  const offers = await groupOffers(db, me, groupId, now);
  const o = offers.find((x) => x.offer.id === offerId);
  if (!o) throw notFound('offer');
  const pickup = cityAt(g.group.city, g.group.day, g.leave.from);
  const payBy = new Date(Math.min(now.getTime() + PAY_HOURS * 3600_000, pickup.getTime() - LAST_PAY_BEFORE_HOURS * 3600_000, o.offer.expiresAt.getTime()));
  if (payBy <= now) throw new ApiError(409, 'too_late', 'It is too close to leaving to pay in parts. Each of you can still book a car alone.');
  return db.transaction(async (tx) => {
    await lockTrip(tx as unknown as Db, groupId);
    const [row] = await tx.select().from(shareGroup).where(eq(shareGroup.id, groupId));
    if (!row || row.status !== 'asking') throw new ApiError(409, 'not_choosing', 'This group is not choosing an offer now.');
    const members = await tx.select().from(shareIntent).where(and(eq(shareIntent.groupId, groupId), eq(shareIntent.status, 'on'))).orderBy(asc(shareIntent.createdAt));
    const openerUser = openerOf(g.members).intent.userId;
    const parts = partsBySeats(o.offer.totalMinor, members.map((m) => m.people), Math.max(0, members.findIndex((m) => m.userId === openerUser)));
    const samples = new Set(g.members.filter((m) => m.profile.sample).map((m) => m.intent.userId));
    for (const [i, m] of members.entries()) {
      const id = newId();
      // A sample traveller's part counts as held at once: no card, no money, only so the demo can be booked.
      const sample = samples.has(m.userId);
      await tx.insert(shareSeat).values({ id, groupId, intentId: m.id, userId: m.userId, offerId, seats: m.people, amountMinor: parts[i]!, currency: o.offer.currency, status: sample ? 'held' : 'due', heldAt: sample ? now : null, createdAt: now });
      await record(tx, 'share_seat', id, 'share_seat.due', 'system', { amountMinor: parts[i]!, seats: m.people, offerId });
      if (sample) await record(tx, 'share_seat', id, 'share_seat.held', 'sample', { amountMinor: parts[i]!, sample: true });
    }
    await tx.update(shareGroup).set({ status: 'picked', offerId, pickedAt: now, payBy }).where(eq(shareGroup.id, groupId));
    await record(tx, 'share_group', groupId, 'share_group.offer_picked', `user:${me.userId}`, { offerId, totalMinor: o.offer.totalMinor, payBy: payBy.toISOString() });
    return { payBy };
  });
}

export async function seatsOf(db: Db, groupId: string) {
  const g = await groupRow(db, groupId);
  if (!g.offerId) return [];
  return db.select().from(shareSeat).where(and(eq(shareSeat.groupId, groupId), eq(shareSeat.offerId, g.offerId), inArray(shareSeat.status, ['due', 'held', 'charged', 'given_up'])));
}

/** My part's payment page. The sandbox stands in for the gateway's own page: card data never reaches Ride2Room. */
export async function paySeat(db: Db, me: Profile, groupId: string, now = new Date()) {
  await groupOf(db, me, groupId); // members only
  await checkDeadline(db, groupId, now);
  const g = await groupOf(db, me, groupId);
  if (g.group.status !== 'picked') throw new ApiError(409, 'not_paying', 'There is nothing to pay in this group now.');
  const [s] = (await seatsOf(db, groupId)).filter((x) => x.userId === me.userId);
  if (!s) throw notFound('seat');
  if (s.status !== 'due') return { seat: s, continueUrl: null };
  return { seat: s, continueUrl: `/pay/sandbox/seat/${s.id}` };
}

/** For the gateway's page: the part, only for its own traveller. */
export async function seatForCheckout(db: Db, userId: string, seatId: string) {
  if (seatId.length > 64) return null;
  const [s] = await db.select().from(shareSeat).where(and(eq(shareSeat.id, seatId), eq(shareSeat.userId, userId)));
  if (!s) return null;
  const g = await groupRow(db, s.groupId);
  return { seat: s, group: g };
}

/**
 * What the gateway tells us about one part: held on the card, or failed. When every part is held, the car is booked
 * in the opener's name (one booking, as drivers work) and every part is charged.
 */
export async function settleSeat(db: Db, seatId: string, outcome: 'succeeded' | 'failed', now = new Date()) {
  const [s0] = await db.select().from(shareSeat).where(eq(shareSeat.id, seatId));
  if (!s0) throw notFound('seat');
  await checkDeadline(db, s0.groupId, now);
  const done = await db.transaction(async (tx) => {
    await lockTrip(tx as unknown as Db, s0.groupId);
    const [g] = await tx.select().from(shareGroup).where(eq(shareGroup.id, s0.groupId));
    const [s] = await tx.select().from(shareSeat).where(eq(shareSeat.id, seatId));
    if (!g || !s || s.status !== 'due' || g.status !== 'picked' || g.offerId !== s.offerId) return null;
    if (outcome === 'failed') {
      await record(tx, 'share_seat', s.id, 'share_seat.failed', 'gateway:sandbox', { amountMinor: s.amountMinor });
      return null;
    }
    await tx.update(shareSeat).set({ status: 'held', heldAt: now }).where(eq(shareSeat.id, s.id));
    await record(tx, 'share_seat', s.id, 'share_seat.held', 'gateway:sandbox', { amountMinor: s.amountMinor });
    const seats = await tx.select().from(shareSeat).where(and(eq(shareSeat.groupId, g.id), eq(shareSeat.offerId, g.offerId!), inArray(shareSeat.status, ['due', 'held'])));
    if (!seats.every((x) => x.status === 'held')) return null;
    // Every part is held: from now on leaving and the deadline wait until the booking is done or undone.
    await tx.update(shareGroup).set({ status: 'booking' }).where(eq(shareGroup.id, g.id));
    await record(tx, 'share_group', g.id, 'share_group.booking', 'system', { offerId: g.offerId });
    return g;
  });
  if (done) await bookGroup(db, done.id, now);
  return (await db.select().from(shareSeat).where(eq(shareSeat.id, seatId)))[0]!;
}

/**
 * Every part is held (status 'booking', so nobody can leave meanwhile): the offer is taken in the opener's name and
 * paid once, through the same steps as any booking. Sandbox only: with a real gateway each part's hold is captured on
 * the gateway's signed notice instead (ADR 0041 part 4b), so this path refuses to run when PAYMENTS_SANDBOX=0.
 */
async function bookGroup(db: Db, groupId: string, now: Date) {
  const g = await groupRow(db, groupId);
  if (g.status !== 'booking' || !g.offerId) return;
  const members = await db
    .select({ userId: shareIntent.userId, profile: { sample: communityProfile.sample } })
    .from(shareIntent)
    .innerJoin(communityProfile, eq(communityProfile.userId, shareIntent.userId))
    .where(and(eq(shareIntent.groupId, groupId), eq(shareIntent.status, 'on')))
    .orderBy(asc(shareIntent.createdAt));
  const opener = members.length ? openerOf(members) : null;
  let bookingId: string | null = null;
  let paid = false;
  try {
    if (process.env.PAYMENTS_SANDBOX === '0') throw new ApiError(409, 'sandbox_only', 'Shared cars are paid through the sandbox only for now.');
    if (!opener) throw new ApiError(409, 'no_members', 'Nobody is left in the group.');
    // An earlier try that stopped halfway left a booking: undo it rather than book twice.
    const [left] = await db.select().from(booking).where(and(eq(booking.offerId, g.offerId), eq(booking.customerId, opener.userId), inArray(booking.status, ['held', 'paid'])));
    if (left) {
      bookingId = left.id;
      paid = left.status === 'paid';
      throw new ApiError(409, 'unfinished_try', 'An earlier booking try stopped halfway.');
    }
    const b = await holdOffer(db, opener.userId, g.offerId, {}, now);
    bookingId = b.id;
    const p = await startPayment(db, opener.userId, b.id, `share:${groupId}:${g.offerId}`, now);
    await settlePayment(db, p.id, 'succeeded', now);
    paid = true;
    await db.transaction(async (tx) => {
      await lockTrip(tx as unknown as Db, groupId);
      const [row] = await tx.select().from(shareGroup).where(eq(shareGroup.id, groupId));
      const held = await tx.select().from(shareSeat).where(and(eq(shareSeat.groupId, groupId), eq(shareSeat.offerId, g.offerId!), inArray(shareSeat.status, ['due', 'held'])));
      if (row?.status !== 'booking' || row.offerId !== g.offerId || !held.length || held.some((s) => s.status !== 'held')) throw new ApiError(409, 'group_changed', 'The group changed while booking.');
      for (const s of held) {
        await tx.update(shareSeat).set({ status: 'charged' }).where(eq(shareSeat.id, s.id));
        await record(tx, 'share_seat', s.id, 'share_seat.charged', 'gateway:sandbox', { amountMinor: s.amountMinor, bookingId: b.id });
      }
      await tx.update(shareGroup).set({ status: 'booked', bookingId: b.id }).where(eq(shareGroup.id, groupId));
      await record(tx, 'share_group', groupId, 'share_group.booked', 'system', { bookingId: b.id, paymentId: p.id, paidBy: 'parts', parts: held.map((s) => ({ seat: s.id, amountMinor: s.amountMinor })) });
    });
  } catch (e) {
    // Undone as far as it got: a paid booking is cancelled with a full refund, a held one let go; every part's hold
    // is let go and the group picks again. Nobody is charged.
    if (bookingId && opener) {
      if (paid) {
        const undone = await cancelBooking(db, opener.userId, bookingId, now, { sharedUndo: true }).then(
          () => true,
          () => false,
        );
        if (!undone) {
          // The refund did not go through: the holds stay and the group stays 'booking'; support sees it, and the next
          // read after 5 minutes tries again.
          await record(db, 'share_group', groupId, 'share_group.undo_failed', 'system', { bookingId, reason: e instanceof ApiError ? e.code : 'error' });
          return;
        }
      } else {
        await db.update(booking).set({ status: 'expired' }).where(and(eq(booking.id, bookingId), eq(booking.status, 'held')));
        await record(db, 'booking', bookingId, 'booking.expired', 'system', { reason: 'shared_booking_undone' });
      }
    }
    await db.transaction(async (tx) => {
      await lockTrip(tx as unknown as Db, groupId);
      await tx.update(shareGroup).set({ status: 'picked' }).where(and(eq(shareGroup.id, groupId), eq(shareGroup.status, 'booking')));
      await releaseSeats(tx as unknown as Db, groupId, 'booking_failed');
      await backToAsking(tx as unknown as Db, groupId, now);
    });
    await record(db, 'share_group', groupId, 'share_group.booking_failed', 'system', { reason: e instanceof ApiError ? e.code : 'error', undone: bookingId ? (paid ? 'refunded' : 'hold_let_go') : 'nothing' });
  }
}

/** The booking of a booked group, for its members: the reference and the ride's state. */
export async function groupBooking(db: Db, groupId: string) {
  const g = await groupRow(db, groupId);
  if (!g.bookingId) return null;
  const [b] = await db.select().from(booking).where(eq(booking.id, g.bookingId));
  return b ?? null;
}

/** For the scheduled job: shared cars whose booking stopped halfway, or whose deadline passed, are settled even if nobody opens them. */
export async function sweepSharedCars(db: Db, now = new Date()) {
  const rows = await db.select({ id: shareGroup.id }).from(shareGroup).where(inArray(shareGroup.status, ['booking', 'picked']));
  for (const r of rows) await checkDeadline(db, r.id, now).catch(() => null);
  return rows.length;
}
