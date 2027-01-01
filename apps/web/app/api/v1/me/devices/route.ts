import { api, body, json } from '@/server/http';
import { addDevice, DeviceInput, listDevices } from '@/server/push';

// The signed-in person's phones with the app (ADR 0043): push notices go to these. No id in the address: only your own.
export function GET(request: Request) {
  return api(request, async (ctx) => json(await listDevices(ctx.db, ctx.user.id)));
}

export function POST(request: Request) {
  return api(request, async (ctx) => json(await addDevice(ctx.db, ctx.user.id, await body(request, DeviceInput)), 201));
}
