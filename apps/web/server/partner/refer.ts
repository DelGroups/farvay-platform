import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import { SITE_URL } from '@/lib/site';
import type { Db } from '../db';
import { booking, offer, provider } from '../db/schema';
import { ApiError } from '../errors';
import { record } from '../events';
import { getSetting } from '../settings';
import type { Partner } from './service';

/*
 * Inviting other companies (ADR 0046). Each company has an invite link with its own code; a company that applies with
 * it and is let in is remembered as invited by it. Once the invited company finishes `refer.rides` bookings, the one
 * who invited it earns `refer.percent` of the value of those first bookings, once (Del, 2027-01-01). Nothing is paid
 * here: payouts start with real payments, and the amount shown is what it will be.
 */

const KIND: Record<string, string> = { transfer: 'Car company', hotel: 'Hotel', ticket: 'Ticket seller', tour: 'Tour company' };

/** Letters of the name and two digits, e.g. CASPIAN47: easy to say on the phone, unique on the site. */
function codeFrom(name: string) {
  const letters = name
    .normalize('NFKD')
    .replace(/[^A-Za-z]/g, '')
    .toUpperCase()
    .slice(0, 8);
  return `${letters.length >= 3 ? letters : 'RIDE'}${String(Math.floor(Math.random() * 90) + 10)}`;
}

async function codeOf(db: Db, p: Partner) {
  const [me] = await db.select({ code: provider.referCode, name: provider.name }).from(provider).where(eq(provider.id, p.company.id));
  if (me?.code) return me.code;
  for (let i = 0; i < 8; i++) {
    const code = codeFrom(me?.name ?? p.company.name);
    const [taken] = await db.select({ id: provider.id }).from(provider).where(eq(provider.referCode, code));
    if (taken) continue;
    // Set only if still empty: two owners opening it at once end up with the same code.
    const [set] = await db
      .update(provider)
      .set({ referCode: code })
      .where(and(eq(provider.id, p.company.id), isNull(provider.referCode)))
      .returning({ code: provider.referCode })
      .catch(() => []);
    if (set?.code) {
      await record(db, 'provider', p.company.id, 'referral.code_made', `user:${p.userId}`, { code });
      return set.code;
    }
    const [again] = await db.select({ code: provider.referCode }).from(provider).where(eq(provider.id, p.company.id));
    if (again?.code) return again.code;
  }
  throw new ApiError(503, 'try_again', 'Try again in a moment.');
}

/**
 * The owner's invite page: the link, the reward rule, and each company that came with it. Owners only. The reward's
 * terms are settings kept in the database only (`refer.rides`, `refer.percent`); without them the page says the terms
 * are coming and counts nothing. A ride counts only if it is finished and its traveller is not already counted, so one
 * person cannot make the reward with their own rides. The inviter sees counts and its own reward, never the other
 * company's takings.
 */
export async function referOf(db: Db, p: Partner) {
  if (p.role !== 'owner') throw new ApiError(403, 'owner_only', 'Only an owner sees the invite page.');
  const code = await codeOf(db, p);
  const rides = await getSetting<number | undefined>(db, 'refer.rides');
  const percent = await getSetting<number | undefined>(db, 'refer.percent');
  const terms = typeof rides === 'number' && rides > 0 && typeof percent === 'number' && percent > 0 ? { rides, percent } : null;
  const invited = await db
    .select({ id: provider.id, name: provider.name, service: provider.service })
    .from(provider)
    .where(eq(provider.referredBy, p.company.id))
    .orderBy(asc(provider.createdAt));
  const done = invited.length
    ? await db
        .select({ p: offer.providerId, total: booking.totalMinor, who: booking.customerId })
        .from(booking)
        .innerJoin(offer, eq(booking.offerId, offer.id))
        .where(and(inArray(offer.providerId, invited.map((c) => c.id)), eq(booking.status, 'completed')))
        .orderBy(asc(booking.createdAt))
    : [];
  const list = invited.map((c) => {
    // The first finished ride of each different traveller.
    const seen = new Set<string>();
    const mine = done.filter((d) => d.p === c.id && !seen.has(d.who) && seen.add(d.who));
    if (!terms) return [c.name, KIND[c.service] ?? 'Company', mine.length, 0, mine.length ? 'set' : 'wait', 'Reward terms coming soon'] as const;
    const first = mine.slice(0, terms.rides);
    const reward = Math.round((first.reduce((a, d) => a + d.total, 0) / 100) * (terms.percent / 100));
    const state = mine.length >= terms.rides ? 'done' : mine.length ? 'set' : 'wait';
    const text = state === 'done' ? `Earned ${reward} AZN, paid once payouts start` : state === 'set' ? `${mine.length} of ${terms.rides} rides done` : 'No finished ride yet';
    // The number column is the inviter's own reward (0 until earned), not the invited company's takings.
    return [c.name, KIND[c.service] ?? 'Company', Math.min(mine.length, terms.rides), state === 'done' ? reward : 0, state, text] as const;
  });
  return {
    code,
    link: `${SITE_URL.replace(/\/$/, '')}/partner?by=${code}`,
    rule: terms,
    list,
    earned: list.filter((x) => x[4] === 'done').reduce((a, x) => a + x[3], 0),
  };
}
