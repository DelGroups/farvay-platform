import { api, body, json } from '@/server/http';
import { DetailsInput, setEventOrderDetails } from '@/server/event-tickets/service';

// Who the tickets are for, while the seats are kept. Needed before paying.
export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return api(request, async (ctx) => {
    const input = await body(request, DetailsInput);
    return json(await setEventOrderDetails(ctx.db, ctx.user.id, (await params).id, input));
  });
}
