import { and, asc, desc, eq, gt, inArray, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from './db';
import { booking, bookingMessage, event, offer, partnerDriver, partnerMember, ride, transferRequest, user } from './db/schema';
import { ApiError, notFound } from './errors';
import { record } from './events';
import { newId } from './ids';
import { pushTo } from './push';
import { CONTACT } from './reviews';
import { chatBookingIds, myDriverId } from './partner/driver';
import { partnerOf, type Partner } from './partner/service';
import { inCity } from '@/lib/destinations';

/*
 * Ride chat (ADR 0042): the traveller and the company (the driver on the ride, or the office) write about one paid
 * booking. Numbers stay hidden; every message is kept as written (append-only). Writing is open from payment until
 * two hours after the ride is done. The text is the writer's own words: whoever shows it escapes it, and the assistant
 * treats it as data, never as instructions.
 */

export const MessageInput = z.object({ text: z.string().trim().min(1).max(500) }).strict();

const AFTER_DONE_MS = 2 * 3600e3;
const BURST = 20; // messages per writer per booking in 10 minutes
const BURST_MS = 10 * 60e3;
const BURST_ALL = 60; // messages per writer across all their bookings in 10 minutes
// Numbers, emails and links stay hidden (Del's rule against going around the platform): they are taken out as written.
const noContacts = (t: string) => t.replace(new RegExp(CONTACT.source, 'gi'), '[removed]');

type Side = { from: 'traveller' | 'driver'; bookingId: string; status: string; doneAt: Date | null };

async function doneAt(db: Db, bookingId: string) {
  const [e] = await db
    .select({ at: event.at })
    .from(event)
    .where(and(eq(event.entity, 'booking'), eq(event.entityId, bookingId), eq(event.type, 'booking.ride_done')))
    .orderBy(desc(event.at))
    .limit(1);
  return e?.at ?? null;
}

/** Who is asking about this booking: its traveller, or the winning company's office or the driver given the ride. Anyone else: not found. */
async function sideOf(db: Db, me: { id: string; email: string }, bookingId: string): Promise<Side> {
  const [row] = await db
    .select({ b: booking, providerId: offer.providerId })
    .from(booking)
    .innerJoin(offer, eq(offer.id, booking.offerId))
    .where(eq(booking.id, bookingId));
  if (!row) throw notFound('booking');
  const base = { bookingId: row.b.id, status: row.b.status };
  if (row.b.customerId === me.id) return { ...base, from: 'traveller', doneAt: await doneAt(db, row.b.id) };
  let p: Partner;
  try {
    p = await partnerOf(db, me);
  } catch {
    throw notFound('booking');
  }
  if (p.company.id !== row.providerId) throw notFound('booking');
  const mine = await myDriverId(db, p).catch(() => {
    throw notFound('booking');
  });
  if (mine) {
    const [rd] = await db
      .select({ id: ride.bookingId })
      .from(ride)
      .where(and(eq(ride.bookingId, row.b.id), eq(ride.driverId, mine)));
    if (!rd) throw notFound('booking');
  }
  return { ...base, from: 'driver', doneAt: await doneAt(db, row.b.id) };
}

function open(s: Side, now: Date) {
  if (s.status === 'paid') return true;
  return s.status === 'completed' && !!s.doneAt && now.getTime() - s.doneAt.getTime() < AFTER_DONE_MS;
}

const view = (m: typeof bookingMessage.$inferSelect) => ({ id: m.id, from: m.from, text: m.text, at: m.at.toISOString(), lang: m.lang ?? undefined });

export async function listMessages(db: Db, me: { id: string; email: string }, bookingId: string, now = new Date()) {
  const s = await sideOf(db, me, bookingId);
  if (!['paid', 'completed', 'cancelled'].includes(s.status)) throw notFound('booking');
  const rows = await db.select().from(bookingMessage).where(eq(bookingMessage.bookingId, s.bookingId)).orderBy(asc(bookingMessage.at), asc(bookingMessage.id)).limit(500);
  return { messages: rows.map(view), you: s.from, open: open(s, now) };
}

export async function postMessage(db: Db, me: { id: string; email: string }, bookingId: string, input: z.infer<typeof MessageInput>, now = new Date()) {
  const s = await sideOf(db, me, bookingId);
  if (!open(s, now))
    throw new ApiError(409, 'chat_closed', s.status === 'completed' ? 'The chat closes two hours after the ride.' : 'The chat opens once the ride is paid.');
  const out = await db.transaction(async (tx) => {
    const d = tx as unknown as Db;
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${'chat:' + s.bookingId}))`);
    const [{ n }] = (await d
      .select({ n: sql<number>`count(*)::int` })
      .from(bookingMessage)
      .where(and(eq(bookingMessage.bookingId, s.bookingId), eq(bookingMessage.authorId, me.id), gt(bookingMessage.at, new Date(now.getTime() - BURST_MS))))) as [
      { n: number },
    ];
    if (n >= BURST) throw new ApiError(429, 'too_many_messages', 'Too many messages at once. Wait a few minutes.');
    const [{ all }] = (await d
      .select({ all: sql<number>`count(*)::int` })
      .from(bookingMessage)
      .where(and(eq(bookingMessage.authorId, me.id), gt(bookingMessage.at, new Date(now.getTime() - BURST_MS))))) as [{ all: number }];
    if (all >= BURST_ALL) throw new ApiError(429, 'too_many_messages', 'Too many messages at once. Wait a few minutes.');
    const id = newId();
    const [m] = await d.insert(bookingMessage).values({ id, bookingId: s.bookingId, from: s.from, authorId: me.id, text: noContacts(input.text) }).returning();
    await record(tx, 'booking_message', id, 'booking_message.sent', `user:${me.id}`, { bookingId: s.bookingId, from: s.from });
    return { message: view(m!) };
  });
  // A notice to the other side's app: who wrote, never what (ADR 0043).
  await pushTo(db, await otherSide(db, s), {
    title: s.from === 'traveller' ? 'New message from your traveller' : 'New message about your ride',
    body: 'Open the chat to read it.',
    url: s.from === 'traveller' ? `/partner#chat-${s.bookingId}` : `/account#trip-${s.bookingId}`,
  });
  return out;
}

/** Who gets the notice: the traveller, or the driver whose own sign-in is linked to the ride. */
async function otherSide(db: Db, s: Side): Promise<string[]> {
  if (s.from === 'driver') {
    const [b] = await db.select({ c: booking.customerId }).from(booking).where(eq(booking.id, s.bookingId));
    return b ? [b.c] : [];
  }
  const rows = await db
    .select({ id: user.id })
    .from(ride)
    .innerJoin(partnerDriver, eq(partnerDriver.id, ride.driverId))
    .innerJoin(partnerMember, eq(partnerMember.id, partnerDriver.memberId))
    .innerJoin(user, eq(sql`lower(${user.email})`, partnerMember.email))
    .where(and(eq(ride.bookingId, s.bookingId), isNull(partnerMember.removedAt)));
  return rows.map((r) => r.id);
}

/**
 * The company panel's chat list (PANEL_LIVE.chats): its bookings from the last two weeks that have messages, with the
 * traveller's first name. A driver's own sign-in gets only the chats of their own rides.
 */
export async function partnerChats(db: Db, p: Partner, now = new Date()) {
  const since = new Date(now.getTime() - 14 * 864e5);
  const rows = await db
    .select({ b: booking, r: transferRequest })
    .from(booking)
    .innerJoin(offer, eq(offer.id, booking.offerId))
    .innerJoin(transferRequest, eq(transferRequest.id, booking.requestId))
    .where(and(eq(offer.providerId, p.company.id), inArray(booking.status, ['paid', 'completed', 'cancelled']), gt(transferRequest.pickupAt, since)))
    .limit(300);
  const allowed = await chatBookingIds(
    db,
    p,
    rows.map((x) => x.b.id),
  );
  const ids = rows.map((x) => x.b.id).filter((id) => allowed.has(id));
  if (!ids.length) return [];
  const msgs = await db.select().from(bookingMessage).where(inArray(bookingMessage.bookingId, ids)).orderBy(asc(bookingMessage.at), asc(bookingMessage.id));
  const by = new Map<string, (typeof msgs)[number][]>();
  for (const m of msgs) by.set(m.bookingId, [...(by.get(m.bookingId) ?? []), m]);
  const hm = (d: Date) => inCity(null, d, { hour: '2-digit', minute: '2-digit' });
  return rows
    .filter((x) => by.has(x.b.id))
    .map(({ b, r }) => {
      const m = by.get(b.id)!;
      const last = m[m.length - 1]!;
      return {
        id: b.id,
        booking: b.id,
        who: (b.passengerName ?? '').trim().split(/\s+/)[0] || 'Traveller',
        re: `${r.fromPlace} → ${r.toPlace}`,
        lang: null,
        un: last.from === 'traveller' ? 1 : 0,
        at: last.at.toISOString(),
        m: m.map((x) => [x.from === 'traveller' ? 't' : 'u', x.text, hm(x.at)]),
      };
    })
    .sort((a, b) => (a.at < b.at ? 1 : -1));
}
