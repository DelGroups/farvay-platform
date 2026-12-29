import { api, json } from '@/server/http';
import { removeCar } from '@/server/partner/fleet';
import { partnerOf } from '@/server/partner/service';

// Take a car off the company's list (owner or office staff). Its history stays.
export function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return api(request, async (ctx) => {
    const { id } = await params;
    return json(await removeCar(ctx.db, await partnerOf(ctx.db, ctx.user), id));
  });
}
