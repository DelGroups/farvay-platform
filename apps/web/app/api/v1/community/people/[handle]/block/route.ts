import { api, json } from '@/server/http';
import { block, requireMember } from '@/server/community/people';

type P = { params: Promise<{ handle: string }> };

// PUT to block, DELETE to undo. Safe to repeat. A block works both ways and ends following both ways.
export function PUT(request: Request, { params }: P) {
  return api(request, async (ctx) => {
    await block(ctx.db, await requireMember(ctx.db, ctx.user as { id: string; anonymous?: boolean }), (await params).handle, true);
    return json({ blocked: true });
  });
}

export function DELETE(request: Request, { params }: P) {
  return api(request, async (ctx) => {
    await block(ctx.db, await requireMember(ctx.db, ctx.user as { id: string; anonymous?: boolean }), (await params).handle, false);
    return json({ blocked: false });
  });
}
