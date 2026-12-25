import { json, publicApi } from '@/server/http';
import { hotelDetail, stayFromQuery } from '@/server/hotels/service';

// Public: one hotel, every room and both prices for a stay. No sign-in.
export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return publicApi(async () => json(hotelDetail((await params).id, stayFromQuery(new URL(request.url).searchParams))));
}
