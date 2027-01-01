import { api, body, idempotent } from '@/server/http';
import { requireMember } from '@/server/community/people';
import { ask, AskInput } from '@/server/community/sharing';

// Ask to join a match: { target, area?, message? }. Needs the identity check. Everyone in that trip answers within 24 hours.
export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return api(request, async (ctx) => {
    const me = await requireMember(ctx.db, ctx.user as { id: string; anonymous?: boolean });
    const input = await body(request, AskInput);
    const id = (await params).id;
    return idempotent(ctx, async () => {
      const r = await ask(ctx.db, me, id, input);
      return { status: 201, body: { ask: { id: r.ask.id, status: r.ask.status }, removed: r.removed, sample: r.sample } };
    });
  });
}
