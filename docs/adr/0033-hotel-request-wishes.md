# ADR 0033: Hotel requests with wishes

Status: accepted (2027-01-01). Builds on ADR 0006 (hotels, "ask for a better price"), 0014 (hotel panel), 0026 (trip planner).

## Context

Del (2027-01-01) described how hotels work on Ride2Room, in two ways:

1. **Request:** the traveller says from which date to which date, how many people, and optionally what they want:
   from which star level up, the smallest room size, the bed type, breakfast and other facilities. The wishes are not
   required, but they help the hotels answer more precisely. The request goes out and hotels answer with prices.
2. **Direct:** the traveller picks a hotel and a room from the list and books it, as on Booking.com.

The direct way and the request already existed (the approved pages' "Ask for a better price", ADR 0006): the request
went to the hotels in the filtered list, each asked about its cheapest room that fits the filters. But only the chosen
rooms reached the server: the hotels never saw what the traveller wanted, there was no room size filter, and an agent
using the API could not say what it wanted without choosing rooms itself.

## Decision

- `price_request.wants` (jsonb, nullable; migration 0032) keeps the traveller's wishes. `POST /api/v1/hotels/price-requests`
  takes an optional `wants`: `stars` (e.g. `[4, 5]`), `minRoomM2`, `beds` (`big` | `twin`), `breakfast`,
  `freeCancellation`, `seaView`, `facilities` (the page's facility ids), `areas`. Unknown wishes are refused (422), not
  ignored. Empty wishes are stored as null.
- With `wants` and no `hotelIds`/`items`, the request goes to **every hotel that meets all the wishes**, each asked
  about its cheapest room and price that fit them. No hotel fits: 422 `no_hotels` ("try with fewer"). A hotel named in
  `hotelIds` is still asked when it misses a wish (about its cheapest room that fits the wishes, else its cheapest).
- The page sends its filters as the wishes, together with the rooms it shows (`items`), so what the traveller sees is
  what is asked. A **"Room size" filter** (20 / 25 / 30 / 40 m² or more, or any) is added after "Beds", in the page's
  own filter style and counting hotels like the other filters (serve-time addition in `public/live/hotels.js`; the
  approved design has no size filter). The design's summary "and the filters you chose" now also counts it.
- `GET /api/v1/hotels/price-requests/{id}` returns `wants` and `wishes` (plain English lines). The hotel panel shows the
  same lines on each question (`describeWants` in `server/hotels/wants.ts`); hotels still never see who asks.
- The wishes are recorded in the `price_request.sent` event.

## Not yet

- Hotels answer with a lower price for the room the site found; a hotel cannot yet offer a *different* room of its own
  (needs real room lists from hotels, not the sample catalogue).
- A free-text note to hotels: left out on purpose (provider-facing text from travellers needs screening first).
- Star levels: the page lets the traveller tick levels (as Booking.com does); "4 stars or more" is shown when the
  ticked levels run up to 5.
