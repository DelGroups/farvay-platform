import { json, publicApi } from '@/server/http';
import { listPlaces } from '@/server/tickets/service';

// Public: every place with tickets in Baku, its hours, ticket types and prices (the same numbers as the ticket page).
export function GET() {
  return publicApi(async () => json(listPlaces()));
}
