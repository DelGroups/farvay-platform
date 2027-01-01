import { z } from 'zod';
import { api, body, json } from '@/server/http';
import { requireMember } from '@/server/community/people';
import { answer } from '@/server/community/sharing';

// Say yes or no to a traveller joining your trip: { yes: true | false }.
export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return api(request, async (ctx) => {
    const me = await requireMember(ctx.db, ctx.user as { id: string; anonymous?: boolean });
    const { yes } = await body(request, z.object({ yes: z.boolean() }).strict());
    return json(await answer(ctx.db, me, (await params).id, yes));
  });
}
