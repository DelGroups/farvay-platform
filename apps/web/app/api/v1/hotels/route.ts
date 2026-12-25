import { json, publicApi } from '@/server/http';
import { searchHotels, stayFromQuery } from '@/server/hotels/service';

// Public: hotels and their lowest price for a stay, the same numbers as the hotel page. No sign-in.
// GET /api/v1/hotels?area=old-city&checkIn=2027-03-12&checkOut=2027-03-15&adults=2&children=8&rooms=1
export function GET(request: Request) {
  return publicApi(async () => {
    const q = new URL(request.url).searchParams;
    return json(searchHotels(stayFromQuery(q), q.get('area')));
  });
}
