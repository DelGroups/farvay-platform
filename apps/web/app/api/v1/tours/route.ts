import { json, publicApi } from '@/server/http';
import { listTours } from '@/server/tours';

// Public: every tour from Baku, its days, group price per seat and the usual private price (the same numbers as the tour page).
export function GET() {
  return publicApi(async () => json(listTours()));
}
