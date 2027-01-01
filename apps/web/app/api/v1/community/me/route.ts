import { inArray } from 'drizzle-orm';
import { api, body, json } from '@/server/http';
import { communityProfile } from '@/server/db/schema';
import { personView } from '@/server/community/api';
import { counts, following, iBlocked, JoinInput, profileOf, requireMember, updateMe } from '@/server/community/people';

// Your own Community profile (null until you first post, follow or write), who you follow and who you blocked.
export function GET(request: Request) {
  return api(request, async (ctx) => {
    const p = await profileOf(ctx.db, ctx.user.id);
    if (!p) return json({ person: null, following: [], blocked: [] });
    const c = (await counts(ctx.db, [p.userId])).get(p.userId)!;
    const ids = [...(await following(ctx.db, p.userId)), ...(await iBlocked(ctx.db, p.userId))];
    const rows = ids.length ? await ctx.db.select({ id: communityProfile.userId, h: communityProfile.handle }).from(communityProfile).where(inArray(communityProfile.userId, ids)) : [];
    const h = new Map(rows.map((r) => [r.id, r.h]));
    const f = await following(ctx.db, p.userId);
    const b = await iBlocked(ctx.db, p.userId);
    return json({ person: personView(p, c), following: [...f].map((id) => h.get(id)).filter(Boolean), blocked: b.map((id) => h.get(id)).filter(Boolean) });
  });
}

// Make or change your profile: { name, home, languages, about }. Others see your first name and one letter only.
export function PATCH(request: Request) {
  return api(request, async (ctx) => {
    const input = await body(request, JoinInput);
    await requireMember(ctx.db, ctx.user as { id: string; anonymous?: boolean }).catch((e) => {
      // Someone whose account has no usable name makes the profile with the name they give here.
      if ((e as { code?: string }).code !== 'name_required') throw e;
    });
    const p = await updateMe(ctx.db, ctx.user.id, input);
    const c = (await counts(ctx.db, [p.userId])).get(p.userId)!;
    return json({ person: personView(p, c) });
  });
}
