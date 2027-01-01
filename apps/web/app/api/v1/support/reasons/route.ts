import { reasons } from '@/server/support/service';

// The reasons and wishes of "Something is wrong" (ADR 0016), the same words as the page: public, for the app and agents.
export function GET() {
  return Response.json(reasons(), { headers: { 'cache-control': 'public, max-age=3600' } });
}
