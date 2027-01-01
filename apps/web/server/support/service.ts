import { and, asc, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { bakuToday } from '@/lib/hotels';
import type { Db } from '../db';
import { booking, hotelBooking, supportCase, supportMessage, ticketItem, ticketOrder, transferRequest, user } from '../db/schema';
import { ApiError, notFound } from '../errors';
import { record } from '../events';
import { newId, newRef } from '../ids';

/*
 * "Something is wrong" (ADR 0016): a traveller tells Ride2Room about a problem with one of their own bookings, and a
 * person on the team answers in the admin panel. Messages are only ever added. A traveller sees only their own cases;
 * the team (owners and support) sees open cases with the traveller's name, never their email or phone.
 */

/** The reasons the approved page offers for each kind of booking. */
export const WHY = {
  transfer: ['driver', 'late', 'car', 'more', 'lost', 'drive'],
  hotel: ['noroom', 'room', 'more', 'noise', 'lost'],
  ticket: ['closed', 'code', 'more'],
} as const;
export const WHY_TEXT: Record<string, string> = {
  driver: 'I can’t find my driver',
  late: 'The driver is late',
  car: 'The car was not as shown',
  more: 'I had to pay more',
  lost: 'I left something behind',
  drive: 'I did not feel safe',
  noroom: 'There is no room for me',
  room: 'The room is not as shown',
  noise: 'Noise or dirt',
  closed: 'It was closed',
  code: 'The code did not work',
};
const WISH = { fix: 'Fix it', refund: 'Money back', know: 'Only wants us to know' } as const;
/** What the traveller picks, in the approved page's words (the team sees WISH). */
const WISH_FOR_TRAVELLER = { fix: 'Fix it', refund: 'Money back', know: 'I only want you to know' } as const;

/** The reasons and wishes of the "Something is wrong" form, for the app and agents (public; the same words as the page). */
export function reasons() {
  const list = (ids: readonly string[]) => ids.map((id) => ({ id, text: WHY_TEXT[id] ?? id }));
  return {
    transfer: list(WHY.transfer),
    hotel: list(WHY.hotel),
    ticket: list(WHY.ticket),
    wishes: Object.entries(WISH_FOR_TRAVELLER).map(([id, text]) => ({ id, text })),
  };
}

const text = z.string().trim().min(5, 'Tell us in a few words.').max(2000);
export const CaseInput = z
  .object({
    about: z.object({ kind: z.enum(['transfer', 'hotel', 'ticket']), id: z.string().min(1).max(60) }).strict(),
    why: z.string().min(1).max(20),
    wish: z.enum(['fix', 'refund', 'know']).default('fix'),
    text,
  })
  .strict();
export const MessageInput = z.object({ text }).strict();

const OPEN_MAX = 10;

/** The day of the trip (Baku), for a booking that belongs to this traveller; otherwise not found. */
async function tripDay(db: Db, userId: string, kind: 'transfer' | 'hotel' | 'ticket', id: string) {
  if (kind === 'transfer') {
    const [r] = await db
      .select({ at: transferRequest.pickupAt, ref: booking.ref })
      .from(booking)
      .innerJoin(transferRequest, eq(transferRequest.id, booking.requestId))
      .where(and(eq(booking.id, id), eq(booking.customerId, userId)));
    return r ? { day: bakuToday(r.at), ref: r.ref } : null;
  }
  if (kind === 'hotel') {
    const [h] = await db.select({ day: hotelBooking.checkIn, ref: hotelBooking.ref }).from(hotelBooking).where(and(eq(hotelBooking.id, id), eq(hotelBooking.customerId, userId)));
    return h ?? null;
  }
  const [o] = await db.select({ ref: ticketOrder.ref }).from(ticketOrder).where(and(eq(ticketOrder.id, id), eq(ticketOrder.customerId, userId)));
  if (!o) return null;
  const [i] = await db.select({ day: ticketItem.day }).from(ticketItem).where(eq(ticketItem.orderId, id)).orderBy(asc(ticketItem.day)).limit(1);
  return { day: i?.day ?? bakuToday(), ref: o.ref };
}

export async function createCase(db: Db, userId: string, input: z.infer<typeof CaseInput>, now = new Date()) {
  if (!(WHY[input.about.kind] as readonly string[]).includes(input.why))
    throw new ApiError(422, 'invalid_why', 'Choose what happened from the list for this booking.');
  const trip = await tripDay(db, userId, input.about.kind, input.about.id);
  if (!trip) throw notFound('booking');
  const [cnt] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(supportCase)
    .where(and(eq(supportCase.customerId, userId), ne(supportCase.status, 'closed')));
  if ((cnt?.n ?? 0) >= OPEN_MAX) throw new ApiError(429, 'too_many_cases', 'You have many open cases. We answer them first; add to one of them instead.');
  const today = bakuToday(now);
  const urgent = Math.abs(Date.parse(trip.day) - Date.parse(today)) <= 864e5;
  return db.transaction(async (tx) => {
    const id = newId();
    const [c] = await tx
      .insert(supportCase)
      .values({ id, ref: newRef('RC'), customerId: userId, aboutKind: input.about.kind, aboutId: input.about.id, why: input.why, wish: input.wish, status: 'open', urgent })
      .returning();
    await tx.insert(supportMessage).values({ id: newId(), caseId: id, author: 'traveller', text: input.text });
    await record(tx, 'support_case', id, 'support_case.opened', `user:${userId}`, { about: input.about, why: input.why, wish: input.wish, urgent });
    return c!;
  });
}

type Case = typeof supportCase.$inferSelect;
type Msg = typeof supportMessage.$inferSelect;

/** What the traveller sees: their words and "Ride2Room support" for the team (never a staff member's name). */
export function caseView(c: Case, msgs: Msg[]) {
  return {
    id: c.id,
    ref: c.ref,
    about: { kind: c.aboutKind, id: c.aboutId },
    why: c.why,
    wish: c.wish,
    status: c.status,
    urgent: c.urgent,
    createdAt: c.createdAt,
    messages: msgs.map((m) => ({ from: m.author === 'traveller' ? 'you' : 'support', text: m.text, at: m.createdAt })),
  };
}

const messagesOf = async (db: Db, ids: string[]) =>
  ids.length ? db.select().from(supportMessage).where(inArray(supportMessage.caseId, ids)).orderBy(asc(supportMessage.createdAt)) : [];

export async function myCases(db: Db, userId: string) {
  const cs = await db.select().from(supportCase).where(eq(supportCase.customerId, userId)).orderBy(desc(supportCase.createdAt)).limit(50);
  const ms = await messagesOf(
    db,
    cs.map((c) => c.id),
  );
  return cs.map((c) => caseView(c, ms.filter((m) => m.caseId === c.id)));
}

async function ownCase(db: Db, userId: string, id: string) {
  const [c] = await db.select().from(supportCase).where(and(eq(supportCase.id, id), eq(supportCase.customerId, userId)));
  if (!c) throw notFound('case');
  return c;
}

export async function myCase(db: Db, userId: string, id: string) {
  const c = await ownCase(db, userId, id);
  return caseView(c, await messagesOf(db, [c.id]));
}

export async function travellerMessage(db: Db, userId: string, id: string, input: z.infer<typeof MessageInput>) {
  await ownCase(db, userId, id);
  return db.transaction(async (tx) => {
    const [c] = await tx.select().from(supportCase).where(eq(supportCase.id, id)).for('update');
    if (c!.status === 'closed') throw new ApiError(409, 'case_closed', 'This case is closed. Open a new one if something is still wrong.');
    const [cnt] = await tx.select({ n: sql<number>`count(*)::int` }).from(supportMessage).where(eq(supportMessage.caseId, id));
    if ((cnt?.n ?? 0) >= 100) throw new ApiError(429, 'too_many_messages', 'This case has many messages. A person reads them all and answers.');
    await tx.insert(supportMessage).values({ id: newId(), caseId: id, author: 'traveller', text: input.text });
    const [nc] = await tx.update(supportCase).set({ status: 'open', updatedAt: new Date() }).where(eq(supportCase.id, id)).returning();
    return caseView(nc!, await messagesOf(tx as unknown as Db, [id]));
  });
}

/* ---------- the team, in the admin panel ---------- */

/** Open and answered cases, the newest problem first, urgent (trip day) on top. */
export async function teamCases(db: Db) {
  const cs = await db
    .select({ c: supportCase, name: user.name })
    .from(supportCase)
    .innerJoin(user, eq(user.id, supportCase.customerId))
    .where(ne(supportCase.status, 'closed'))
    .orderBy(desc(supportCase.urgent), asc(supportCase.updatedAt))
    .limit(100);
  const ms = await messagesOf(
    db,
    cs.map((x) => x.c.id),
  );
  return cs.map(({ c, name }) => ({
    id: c.id,
    ref: c.ref,
    traveller: name || 'A traveller',
    about: { kind: c.aboutKind, id: c.aboutId },
    why: WHY_TEXT[c.why] ?? c.why,
    wish: WISH[c.wish as keyof typeof WISH] ?? c.wish,
    status: c.status,
    urgent: c.urgent,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
    messages: ms.filter((m) => m.caseId === c.id).map((m) => ({ from: m.author === 'traveller' ? 'traveller' : 'team', text: m.text, at: m.createdAt })),
  }));
}

export async function teamReply(db: Db, memberId: string, id: string, input: z.infer<typeof MessageInput>) {
  return db.transaction(async (tx) => {
    const [c] = await tx.select().from(supportCase).where(eq(supportCase.id, id)).for('update');
    if (!c) throw notFound('case');
    if (c.status === 'closed') throw new ApiError(409, 'case_closed', 'This case is closed.');
    await tx.insert(supportMessage).values({ id: newId(), caseId: id, author: `staff:${memberId}`, text: input.text });
    await tx.update(supportCase).set({ status: 'answered', updatedAt: new Date() }).where(eq(supportCase.id, id));
    await record(tx, 'support_case', id, 'support_case.answered', `staff:${memberId}`);
    return { ok: true };
  });
}

export async function teamClose(db: Db, memberId: string, id: string) {
  return db.transaction(async (tx) => {
    const [c] = await tx.select().from(supportCase).where(eq(supportCase.id, id)).for('update');
    if (!c) throw notFound('case');
    if (c.status === 'closed') return { ok: true };
    await tx.update(supportCase).set({ status: 'closed', updatedAt: new Date() }).where(eq(supportCase.id, id));
    await record(tx, 'support_case', id, 'support_case.closed', `staff:${memberId}`);
    return { ok: true };
  });
}

export async function teamReopen(db: Db, memberId: string, id: string) {
  return db.transaction(async (tx) => {
    const [c] = await tx.select().from(supportCase).where(eq(supportCase.id, id)).for('update');
    if (!c) throw notFound('case');
    if (c.status !== 'closed') return { ok: true };
    await tx.update(supportCase).set({ status: 'open', updatedAt: new Date() }).where(eq(supportCase.id, id));
    await record(tx, 'support_case', id, 'support_case.reopened', `staff:${memberId}`);
    return { ok: true };
  });
}
