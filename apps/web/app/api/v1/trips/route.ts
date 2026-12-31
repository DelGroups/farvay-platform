import { ApiError } from '@/server/errors';
import { api, body, idempotent, json } from '@/server/http';
import { createTrip, myTrips, TripInput } from '@/server/trips';

// "Get offers for all" from the trip planner (ADR 0026): one call asks drivers and hotels for every part of the trip.
// Needs a signed-in account (not a guest), because the offers wait in the traveller's own trips.
export function POST(request: Request) {
  return api(request, async (ctx) => {
    if ((ctx.user as { anonymous?: boolean }).anonymous) throw new ApiError(401, 'sign_in_required', 'Sign in with an email code first, so the offers reach you.');
    const input = await body(request, TripInput);
    return idempotent(ctx, async () => ({ status: 201, body: { trip: await createTrip(ctx.db, ctx.user.id, input) } }));
  });
}

export function GET(request: Request) {
  return api(request, async (ctx) => json({ trips: await myTrips(ctx.db, ctx.user.id) }));
}
