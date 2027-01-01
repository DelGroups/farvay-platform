import { z } from 'zod';
import { api, body, json } from '@/server/http';
import { requireMember } from '@/server/community/people';
import { pickOffer } from '@/server/community/sharing-book';

// Pick one offer: { offer }. The opener, within 12 hours of asking; after that anyone in the group.
export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return api(request, async (ctx) => {
    const me = await requireMember(ctx.db, ctx.user as { id: string; anonymous?: boolean });
    const { offer } = await body(request, z.object({ offer: z.string().min(1).max(64) }).strict());
    const r = await pickOffer(ctx.db, me, (await params).id, offer);
    return json({ payBy: r.payBy.toISOString() });
  });
}
