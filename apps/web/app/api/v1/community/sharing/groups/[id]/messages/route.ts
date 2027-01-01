import { z } from 'zod';
import { api, body, idempotent } from '@/server/http';
import { requireMember } from '@/server/community/people';
import { groupSay } from '@/server/community/sharing';

// Write to your group: { text }. Numbers, emails and links are always removed.
export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return api(request, async (ctx) => {
    const me = await requireMember(ctx.db, ctx.user as { id: string; anonymous?: boolean });
    const { text } = await body(request, z.object({ text: z.string().max(500) }).strict());
    const id = (await params).id;
    return idempotent(ctx, async () => {
      const r = await groupSay(ctx.db, me, id, text);
      return { status: 201, body: { message: { id: r.message.id, mine: true, text: r.message.text, createdAt: r.message.createdAt.toISOString() }, removed: r.removed } };
    });
  });
}
