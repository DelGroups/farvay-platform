import { api, body, idempotent } from '@/server/http';
import { addDriver, DriverInput } from '@/server/partner/fleet';
import { partnerOf } from '@/server/partner/service';

// A new driver on the company's list (owner or office staff). The list itself comes with GET /api/v1/partner/cars.
export function POST(request: Request) {
  return api(request, async (ctx) => {
    const p = await partnerOf(ctx.db, ctx.user);
    const input = await body(request, DriverInput);
    return idempotent(ctx, async () => ({ status: 201, body: { driver: await addDriver(ctx.db, p, input) } }));
  });
}
