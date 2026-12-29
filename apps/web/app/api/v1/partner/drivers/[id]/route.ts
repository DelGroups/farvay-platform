import { api, json } from '@/server/http';
import { removeDriver } from '@/server/partner/fleet';
import { partnerOf } from '@/server/partner/service';

// Take a driver off the company's list (owner or office staff). Their past rides stay.
export function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return api(request, async (ctx) => {
    const { id } = await params;
    return json(await removeDriver(ctx.db, await partnerOf(ctx.db, ctx.user), id));
  });
}
