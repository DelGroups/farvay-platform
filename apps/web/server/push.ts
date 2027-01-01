import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from './db';
import { userDevice } from './db/schema';
import { notFound } from './errors';
import { newId } from './ids';

/*
 * Push notices to the Ride2Room apps (ADR 0043). The app gives its Expo push token after sign-in; the server sends
 * short notices where service-day texts and chat go. Without PUSH_PROVIDER=expo nothing leaves the server (stand-in),
 * like the SMS stand-in. A notice never carries a price, a code, or what someone wrote: it says what happened and
 * opens the right screen.
 */

export const DeviceInput = z
  .object({
    token: z.string().regex(/^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,200}\]$/, 'An Expo push token, e.g. ExponentPushToken[xxxx]'),
    platform: z.enum(['ios', 'android']),
  })
  .strict();

const MAX_DEVICES = 10;

const view = (d: typeof userDevice.$inferSelect) => ({ id: d.id, platform: d.platform, addedAt: d.createdAt.toISOString(), lastSeenAt: d.lastSeenAt.toISOString() });

/** Adds this phone, or moves it to this person if someone else had signed in on it before. */
export async function addDevice(db: Db, userId: string, input: z.infer<typeof DeviceInput>, now = new Date()) {
  return db.transaction(async (tx) => {
    const d = tx as unknown as Db;
    const [row] = await d
      .insert(userDevice)
      .values({ id: newId(), userId, token: input.token, platform: input.platform, lastSeenAt: now })
      .onConflictDoUpdate({ target: userDevice.token, set: { userId, platform: input.platform, lastSeenAt: now, removedAt: null } })
      .returning();
    // At most ten phones per person: the ones not seen for longest go.
    const live = await d
      .select({ id: userDevice.id })
      .from(userDevice)
      .where(and(eq(userDevice.userId, userId), isNull(userDevice.removedAt)))
      .orderBy(asc(userDevice.lastSeenAt));
    const extra = live.slice(0, Math.max(0, live.length - MAX_DEVICES)).map((x) => x.id);
    if (extra.length) await d.update(userDevice).set({ removedAt: now }).where(inArray(userDevice.id, extra));
    return { device: view(row!) };
  });
}

export async function listDevices(db: Db, userId: string) {
  const rows = await db
    .select()
    .from(userDevice)
    .where(and(eq(userDevice.userId, userId), isNull(userDevice.removedAt)))
    .orderBy(asc(userDevice.createdAt));
  return { devices: rows.map(view) };
}

/** Sign-out on a phone: it stops getting notices. Only the person's own phones. */
export async function removeDevice(db: Db, userId: string, id: string, now = new Date()) {
  const [row] = await db
    .update(userDevice)
    .set({ removedAt: now })
    .where(and(eq(userDevice.id, id), eq(userDevice.userId, userId), isNull(userDevice.removedAt)))
    .returning({ id: userDevice.id });
  if (!row) throw notFound('device');
  return { id, removed: true };
}

export type Notice = { title: string; body: string; url: string };

/** What was "sent" by the stand-in, for tests (the newest last, at most 50). */
export const pushLog: { to: string[]; notice: Notice }[] = [];

/** Sends a notice to every phone of these people. Never throws: a notice must not break the step that caused it. */
export async function pushTo(db: Db, userIds: string[], notice: Notice) {
  try {
    const ids = [...new Set(userIds.filter(Boolean))];
    if (!ids.length) return;
    const rows = await db
      .select({ id: userDevice.id, token: userDevice.token })
      .from(userDevice)
      .where(and(inArray(userDevice.userId, ids), isNull(userDevice.removedAt)));
    if (!rows.length) return;
    if (process.env.PUSH_PROVIDER !== 'expo') {
      pushLog.push({ to: rows.map((r) => r.id), notice });
      if (pushLog.length > 50) pushLog.shift();
      return;
    }
    const res = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(process.env.EXPO_ACCESS_TOKEN ? { Authorization: `Bearer ${process.env.EXPO_ACCESS_TOKEN}` } : {}),
      },
      body: JSON.stringify(rows.map((r) => ({ to: r.token, title: notice.title, body: notice.body, data: { url: notice.url }, sound: 'default' }))),
      signal: AbortSignal.timeout(5000),
    });
    const out = (await res.json().catch(() => null)) as { data?: { status: string; details?: { error?: string } }[] } | null;
    // A phone where the app is gone is forgotten.
    const gone = (out?.data ?? []).map((t, i) => (t.details?.error === 'DeviceNotRegistered' ? rows[i]?.id : null)).filter((x): x is string => !!x);
    if (gone.length) await db.update(userDevice).set({ removedAt: new Date() }).where(inArray(userDevice.id, gone));
  } catch (e) {
    console.error('[push] not sent', (e as Error).message);
  }
}
