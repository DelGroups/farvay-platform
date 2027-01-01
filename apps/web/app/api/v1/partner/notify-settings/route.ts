import { api, body, json } from "@/server/http";
import { NotifyInput, getNotify, saveNotify } from "@/server/partner/prefs";
import { partnerOf } from "@/server/partner/service";

// What the signed-in person gets a message for (their own choices only). ADR 0038.
export function GET(request: Request) {
  return api(request, async (ctx) =>
    json({
      notify: await getNotify(ctx.db, await partnerOf(ctx.db, ctx.user)),
    }),
  );
}

export function PUT(request: Request) {
  return api(request, async (ctx) => {
    const p = await partnerOf(ctx.db, ctx.user);
    return json({
      notify: await saveNotify(ctx.db, p, await body(request, NotifyInput)),
    });
  });
}
