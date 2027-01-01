import { z } from 'zod';
import { api, body, json } from '@/server/http';
import { requireMember } from '@/server/community/people';
import { checkIdentity } from '@/server/community/sharing';

// The identity check before trip sharing: a stand-in until a licensed company is chosen. { adult: true }. Only the answer is kept.
export function POST(request: Request) {
  return api(request, async (ctx) => {
    const me = await requireMember(ctx.db, ctx.user as { id: string; anonymous?: boolean });
    const { adult } = await body(request, z.object({ adult: z.boolean() }).strict());
    return json(await checkIdentity(ctx.db, me, adult));
  });
}
