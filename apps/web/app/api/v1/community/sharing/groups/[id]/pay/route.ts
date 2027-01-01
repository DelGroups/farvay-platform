import { api, json } from '@/server/http';
import { requireMember } from '@/server/community/people';
import { paySeat } from '@/server/community/sharing-book';

// Pay your own part: returns the gateway's page (continueUrl). Held on your card until every part is held.
export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return api(request, async (ctx) => {
    const me = await requireMember(ctx.db, ctx.user as { id: string; anonymous?: boolean });
    const r = await paySeat(ctx.db, me, (await params).id);
    return json({ seat: { id: r.seat.id, amountMinor: r.seat.amountMinor, currency: r.seat.currency, status: r.seat.status }, continueUrl: r.continueUrl });
  });
}
