import { json, publicApi } from '@/server/http';
import { listEvents } from '@/server/event-tickets/service';

// Public: concerts, theatre and children's shows in Baku, with their dates, prices and cancellation rules (ADR 0035).
export function GET() {
  return publicApi(async () => json(listEvents()));
}
