import { api, json } from '@/server/http';
import { requireMember } from '@/server/community/people';
import { matchesFor } from '@/server/community/sharing';
import { matchView } from '@/server/community/sharing-api';

// Up to three trips you can join for this sharing, the one that saves most first.
export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return api(request, async (ctx) => {
    const me = await requireMember(ctx.db, ctx.user as { id: string; anonymous?: boolean });
    return json({ items: (await matchesFor(ctx.db, me, (await params).id)).map(matchView) });
  });
}
