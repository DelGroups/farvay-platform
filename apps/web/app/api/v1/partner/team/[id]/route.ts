import { api, idempotent } from '@/server/http';
import { partnerOf } from '@/server/partner/service';
import { removeMember } from '@/server/partner/team';

// An owner takes a person off the team. The row stays for the history; the person no longer gets in.
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return api(request, async (ctx) => {
    const p = await partnerOf(ctx.db, ctx.user);
    return idempotent(ctx, async () => ({ status: 200, body: await removeMember(ctx.db, p, id) }));
  });
}
