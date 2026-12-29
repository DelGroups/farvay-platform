import { api, body, idempotent, json } from '@/server/http';
import { addCar, CarInput, fleetOf } from '@/server/partner/fleet';
import { partnerOf } from '@/server/partner/service';

// The company's cars and drivers (GET), and a new car (POST, owner or office staff). A new car waits for its check.
export function GET(request: Request) {
  return api(request, async (ctx) => json(await fleetOf(ctx.db, await partnerOf(ctx.db, ctx.user))));
}

export function POST(request: Request) {
  return api(request, async (ctx) => {
    const p = await partnerOf(ctx.db, ctx.user);
    const input = await body(request, CarInput);
    return idempotent(ctx, async () => ({ status: 201, body: { car: await addCar(ctx.db, p, input) } }));
  });
}
