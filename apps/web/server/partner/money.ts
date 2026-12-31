import { and, eq, inArray } from 'drizzle-orm';
import type { Db } from '../db';
import { booking, event, offer } from '../db/schema';
import { ApiError } from '../errors';
import { rulesFor, type Partner } from './service';

/*
 * The company's money page (ADR 0009): where each AZN of its rides is. Only an owner sees it.
 * - booked, not done yet: paid rides still to drive;
 * - done, waiting for payday: finished rides not paid out yet;
 * - paid: payouts, which start only once real payments are on (Del chooses the gateway), so the list is empty until then.
 * The company's part is the price minus Ride2Room's share, a rule kept only in the database ("share.car"); without it
 * only the full prices are given. No card or bank detail is here.
 */

const WEEKS = 8;
const DAY = 864e5;

export async function moneyOf(db: Db, p: Partner, now = new Date()) {
  if (p.role !== 'owner') throw new ApiError(403, 'owner_only', 'Only an owner sees the money page.');
  if (p.company.service !== 'transfer') throw new ApiError(422, 'not_for_this_service', 'The money page is for transfer companies for now.');
  const rules = await rulesFor(db);
  const raw = rules['share.car'];
  const share = typeof raw === 'number' && raw >= 0 && raw < 100 ? raw : null;
  const part = (minor: number) => (share === null ? null : Math.round(minor * (1 - share / 100)));

  const rows = await db
    .select({ id: booking.id, status: booking.status, totalMinor: booking.totalMinor, createdAt: booking.createdAt })
    .from(booking)
    .innerJoin(offer, eq(booking.offerId, offer.id))
    .where(and(eq(offer.providerId, p.company.id), inArray(booking.status, ['paid', 'completed'])));
  const doneIds = rows.filter((r) => r.status === 'completed').map((r) => r.id);
  const doneAt = new Map<string, Date>();
  if (doneIds.length) {
    const evs = await db
      .select({ id: event.entityId, at: event.at })
      .from(event)
      .where(and(eq(event.entity, 'booking'), eq(event.type, 'booking.ride_done'), inArray(event.entityId, doneIds)));
    for (const e of evs) doneAt.set(e.id, e.at);
  }

  const sum = (list: typeof rows) => {
    const gross = list.reduce((a, r) => a + r.totalMinor, 0);
    const net = part(gross);
    return { rides: list.length, total: gross / 100, yours: net === null ? null : net / 100 };
  };
  const end = now.getTime();
  const weeks = Array.from({ length: WEEKS }, (_, i) => {
    const to = end - (WEEKS - 1 - i) * 7 * DAY;
    const from = to - 7 * DAY;
    const inWeek = rows.filter((r) => {
      // A ride closed without the driver's "done" step (for example by support) counts at its booking time.
      const at = (doneAt.get(r.id) ?? r.createdAt)?.getTime();
      return r.status === 'completed' && at !== undefined && at > from && at <= to;
    });
    return { until: new Date(to).toISOString(), ...sum(inWeek) };
  });

  return {
    currency: 'AZN',
    sharePercent: share,
    booked: sum(rows.filter((r) => r.status === 'paid')),
    waiting: sum(rows.filter((r) => r.status === 'completed')),
    paid: { rides: 0, total: 0, yours: 0 },
    weeks,
    payouts: [] as { at: string; rides: number; yours: number }[],
  };
}
