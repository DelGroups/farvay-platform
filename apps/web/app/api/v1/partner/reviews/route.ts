import { api, json } from '@/server/http';
import { partnerOf } from '@/server/partner/service';
import { companyReviews } from '@/server/reviews';

// The company's own reviews, rating and the numbers behind its level. Nobody sees another company's.
export function GET(request: Request) {
  return api(request, async (ctx) => json(await companyReviews(ctx.db, await partnerOf(ctx.db, ctx.user))));
}
