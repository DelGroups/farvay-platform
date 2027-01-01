import { api, body, json } from "@/server/http";
import { AreaInput, getArea, saveArea } from "@/server/partner/prefs";
import { partnerOf } from "@/server/partner/service";

// Where the company works (owner and office staff of a car or tour company). ADR 0038.
export function GET(request: Request) {
  return api(request, async (ctx) =>
    json({ area: await getArea(ctx.db, await partnerOf(ctx.db, ctx.user)) }),
  );
}

export function PUT(request: Request) {
  return api(request, async (ctx) => {
    const p = await partnerOf(ctx.db, ctx.user);
    return json({
      area: await saveArea(ctx.db, p, await body(request, AreaInput)),
    });
  });
}
