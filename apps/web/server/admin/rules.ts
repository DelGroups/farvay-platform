import { eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db';
import { setting } from '../db/schema';
import { ApiError } from '../errors';
import { record } from '../events';
import type { Staff } from './access';

/**
 * Ride2Room's rules for the panels (shares, times, limits, sentences): setting rows "rules.<key>", kept only in the
 * database, never in this public code. Owners change them; every change is written to history with the old value.
 */
export const RulesInput = z.object({
  values: z
    .record(z.string().regex(/^[A-Za-z0-9]+(\.[A-Za-z0-9]+)*$/, 'Keys are words joined by dots'), z.unknown())
    .refine((v) => Object.keys(v).length > 0 && Object.keys(v).length <= 100, 'Send 1 to 100 values')
    .refine((v) => JSON.stringify(v).length <= 50000, 'Too long'),
});

const SESSION_KEYS = ['session.idleMinutes', 'session.maxHours', 'session.freshMinutes'];

export async function saveRules(db: Db, st: Staff, values: Record<string, unknown>) {
  // A test team never changes Ride2Room's rules. Only the automatic tests, on their own throwaway database, may turn this on.
  if (st.member.sample && !(process.env.FARVAY_TEST_RULES === '1' && !process.env.VERCEL_ENV))
    throw new ApiError(403, 'sample_cannot_change_rules', 'A test team cannot change Ride2Room’s rules.');
  for (const k of SESSION_KEYS)
    if (k in values && !(typeof values[k] === 'number' && (values[k] as number) > 0 && (values[k] as number) <= 10000))
      throw new z.ZodError([{ code: 'custom', path: ['values', k], message: 'Must be a number above zero' }]);
  const keys = Object.keys(values).map((k) => `rules.${k}`);
  return db.transaction(async (tx) => {
    const before = await tx.select().from(setting).where(inArray(setting.key, keys));
    const old = Object.fromEntries(before.map((r) => [r.key, r.value]));
    for (const [k, value] of Object.entries(values)) {
      const key = `rules.${k}`;
      if (key in old) await tx.update(setting).set({ value, updatedAt: new Date() }).where(eq(setting.key, key));
      else await tx.insert(setting).values({ key, value });
    }
    await record(tx, 'setting', 'rules', 'changed', st.userId, { old, new: values });
    return { saved: Object.keys(values) };
  });
}
