import { z } from 'zod';
import { ApiError } from '../errors';
import type { Db } from '../db';
import { draft, extraFor, townOfPlace } from '@/lib/chista-trip';
import { getPost, type Card } from './posts';
import type { TownId } from '@/lib/towns';

/** The planner town a post points to: its place, or the town its Chista card names. Null when Chista has nothing to offer. */
export function townOf(c: Card): TownId | null {
  const a = c.post.attach as { kind?: string; dest?: string } | null;
  if (a && a.kind !== 'chista') return null; // a trip plan, sharing or tickets have their own button
  return townOfPlace(c.post.place) ?? townOfPlace(a?.dest);
}

const day = () => new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10);
const flag = z.enum(['0', '1', 'true', 'false']).optional().transform((v) => v === '1' || v === 'true');

export const PlanQuery = z.object({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  adults: z.coerce.number().int().min(1).max(7).default(2),
  kids: z.coerce.number().int().min(0).max(6).default(0),
  nights: z.coerce.number().int().min(1).max(7).default(1),
  cheaper: flag,
  extra: flag,
  share: flag,
});

/** Chista's draft for "Plan this with Chista" on a post. Nothing is stored, booked or paid. */
export async function planFromPost(db: Db, viewer: { id: string } | null, postId: string, q: z.infer<typeof PlanQuery>) {
  const c = await getPost(db, viewer, postId);
  const town = townOf(c);
  if (!town) throw new ApiError(404, 'no_plan', 'Chista has no trip for this post.');
  if (q.adults + q.kids > 7) throw new ApiError(422, 'too_many_people', 'Up to 7 people in one plan.');
  const tomorrow = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
  const d = q.day && q.day >= tomorrow ? q.day : day();
  const out = draft({ town, day: d, adults: q.adults, kids: q.kids, nights: q.nights, cheaper: q.cheaper, extra: q.extra, share: q.share });
  return {
    post: c.post.id,
    town,
    day: d,
    extra: extraFor(town),
    ...out,
    currency: 'AZN',
    estimate: true,
    note: 'An estimate at today’s prices, until drivers and hotels answer. Nothing is booked or paid. Open the plan to change it, then send it for offers.',
  };
}
