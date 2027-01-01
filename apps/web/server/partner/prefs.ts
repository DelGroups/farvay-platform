import { and, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db';
import { partnerPref, user, type transferRequest } from '../db/schema';
import { ApiError } from '../errors';
import { record } from '../events';
import { areaOf } from './rules';
import type { Partner } from './service';

/**
 * The partner panel's settings that are not prices (ADR 0038): what each person gets a message for, and where the
 * company works. Kept per company on the server; every save is an event.
 */

const on = z.union([z.literal(0), z.literal(1)]);

/** One person's choices. A booking to confirm and a problem on a ride always reach them: those are not here. */
export const NotifyInput = z
  .object({
    push: on,
    mail: on,
    near: on,
    min: z.number().int().min(1).max(20),
    day: on,
    autoo: on,
    chat: on,
    paid: on,
  })
  .strict();
export type Notify = z.infer<typeof NotifyInput>;
export const NOTIFY_DEFAULT: Notify = {
  push: 1,
  mail: 1,
  near: 1,
  min: 1,
  day: 1,
  autoo: 1,
  chat: 1,
  paid: 1,
};

/**
 * Where a transfer or tour company works. The airport and out-of-town switches decide which requests it sees now.
 * The start place and distance are kept for the map; they narrow requests once addresses have map positions.
 */
export const AreaInput = z
  .object({
    base: z.string().trim().max(120),
    km: z.number().int().min(5).max(500),
    air: on,
    far: on,
  })
  .strict();
export type WorkArea = z.infer<typeof AreaInput>;
export const AREA_DEFAULT: WorkArea = { base: '', km: 60, air: 1, far: 1 };

async function load<T extends object>(db: Db, providerId: string, userId: string, kind: 'notify' | 'area', schema: z.ZodType<T>, fallback: T) {
  const [row] = await db
    .select()
    .from(partnerPref)
    .where(and(eq(partnerPref.providerId, providerId), eq(partnerPref.userId, userId), eq(partnerPref.kind, kind)));
  if (!row) return { ...fallback, updatedAt: null as string | null };
  const ok = schema.safeParse(row.data);
  return {
    ...(ok.success ? ok.data : fallback),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function save(db: Db, p: Partner, userId: string, kind: 'notify' | 'area', data: Record<string, unknown>, now: Date) {
  await db.transaction(async (tx) => {
    await tx
      .insert(partnerPref)
      .values({ providerId: p.company.id, userId, kind, data, updatedAt: now })
      .onConflictDoUpdate({
        target: [partnerPref.providerId, partnerPref.userId, partnerPref.kind],
        set: { data, updatedAt: now },
      });
    await record(tx, 'partner_pref', `${p.company.id}:${kind}`, 'partner_pref.saved', `user:${p.userId}`, { kind, data, person: userId || null });
  });
}

/** Each person sets their own; nobody reads or changes another person's. */
export const getNotify = (db: Db, p: Partner) => load(db, p.company.id, p.userId, 'notify', NotifyInput, NOTIFY_DEFAULT);
export async function saveNotify(db: Db, p: Partner, input: Notify, now = new Date()) {
  await save(db, p, p.userId, 'notify', input, now);
  return getNotify(db, p);
}

/** The work area belongs to the company: owner and office staff change it, drivers don't see it. */
function office(p: Partner) {
  if (p.role === 'driver') throw new ApiError(403, 'role_cannot_see', 'Only the owner and office staff set the work area.');
  if (p.company.service !== 'transfer' && p.company.service !== 'tour')
    throw new ApiError(422, 'not_for_this_service', 'A work area is for car and tour companies.');
}
export const loadArea = (db: Db, providerId: string) => load(db, providerId, '', 'area', AreaInput, AREA_DEFAULT);
export async function getArea(db: Db, p: Partner) {
  office(p);
  return loadArea(db, p.company.id);
}
export async function saveArea(db: Db, p: Partner, input: WorkArea, now = new Date()) {
  office(p);
  await save(db, p, '', 'area', input, now);
  return loadArea(db, p.company.id);
}

/** Does a request fall inside the company's area? Airport trips need "air"; trips to or from further away need "far". */
export function inArea(a: Pick<WorkArea, 'air' | 'far'>, r: Pick<typeof transferRequest.$inferSelect, 'fromPlace' | 'toPlace' | 'kind' | 'outsideCity'>) {
  const ends = [areaOf(r.fromPlace), r.kind === 'hourly' ? null : areaOf(r.toPlace)];
  if (!a.air && ends.includes('gyd')) return false;
  if (!a.far && (ends.includes('az') || r.outsideCity)) return false;
  return true;
}

/**
 * Of these team addresses, the ones that still want new-request emails ("By email" on). Emails that always go out
 * (a booking to confirm, a problem on a ride) do not ask this.
 */
export async function wantRequestMail(db: Db, emails: string[]) {
  if (!emails.length) return emails;
  const users = await db.select({ id: user.id, email: user.email }).from(user).where(inArray(user.email, emails));
  if (!users.length) return emails;
  const prefs = await db
    .select({ userId: partnerPref.userId, data: partnerPref.data })
    .from(partnerPref)
    .where(and(eq(partnerPref.kind, 'notify'), inArray(partnerPref.userId, users.map((u) => u.id))));
  const off = new Set(
    prefs.filter((r) => NotifyInput.safeParse(r.data).data?.mail === 0).map((r) => users.find((u) => u.id === r.userId)!.email.toLowerCase()),
  );
  return emails.filter((e) => !off.has(e.toLowerCase()));
}
