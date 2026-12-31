import { api, json } from '@/server/http';
import { hotelPriceQuestions } from '@/server/partner/hotel';
import { partnerOf } from '@/server/partner/service';

// "Ask for a better price" questions the hotel can still answer (the stay only, no traveller details).
export function GET(request: Request) {
  return api(request, async (ctx) => json({ questions: await hotelPriceQuestions(ctx.db, await partnerOf(ctx.db, ctx.user)) }));
}
