import { api, body, idempotent } from '@/server/http';
import { partnerOf } from '@/server/partner/service';
import { checkTicket, DoorCheck } from '@/server/partner/tickets';

// The code under a ticket, checked at the door: a good ticket for today is let in once.
export async function POST(request: Request) {
  return api(request, async (ctx) => {
    const p = await partnerOf(ctx.db, ctx.user);
    const input = await body(request, DoorCheck);
    return idempotent(ctx, async () => ({ status: 200, body: await checkTicket(ctx.db, p, input) }));
  });
}
