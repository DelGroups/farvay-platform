import { api, json } from '@/server/http';
import { requireMember } from '@/server/community/people';
import { askDrivers } from '@/server/community/sharing-book';

// The one who opened the trip asks our drivers: one request for the whole group (every person and bag, areas only).
export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return api(request, async (ctx) => {
    const me = await requireMember(ctx.db, ctx.user as { id: string; anonymous?: boolean });
    return json(await askDrivers(ctx.db, me, (await params).id));
  });
}
