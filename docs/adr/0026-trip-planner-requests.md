# ADR 0026: The trip planner on the site, and asking for a whole trip

Status: accepted, 2026-12-31. The planner page (W35) was agreed by Del on 2026-12-31 with three design fixes, all done. Builds on ADR 0004 (designs served as they are), ADR 0005 (transfers), ADR 0007 (hotels) and ADR 0024 (trip shapes).

## Decision

- **The page** is served at `/plan` as designed (`designs/planner.html`, `/plan.md` twin). The plan is in the address (`#plan--DATE--2a0k--baku2-gabala1-...`). Photo and map credits in the footer stay.
- **"Get offers for all" is one call:** `POST /api/v1/trips` (signed-in account, Idempotency-Key). The page signs the traveller in with an email code first (a small code box added by the page bridge; the design had no code step), because the offers wait in the traveller's own trips.
  - every car ride becomes an ordinary transfer request, drivers send offers; the planner's places are named as on the page ("Baku airport", "Gabala"); pickup 10:00 Baku time on the day of the ride unless a time is given;
  - every day out by car becomes a car by the hour (8 hours, outside the city allowed) from that town;
  - every night in Baku becomes a price request to Baku's hotels of the chosen kind (simple 1-3 stars, comfortable 3-4, best 4-5);
  - **hotels in other towns are not on Ride2Room yet.** Those nights are kept with the trip, and the check page and the sent page say so; the page never says "waiting for the first offer" for them.
  - bags by number and size are required whenever there is a ride (Del's luggage rule), and the car class limits apply to every ride.
  - **all or nothing:** every part is checked first and everything is created in one transaction, so a refused ride (for example too many people for the car) sends nothing.
  - at most 5 trips per traveller per day (429 `too_many_trips`), counted under a per-traveller lock so parallel sends cannot pass together;
  - **one cap for every path:** a traveller may have at most 30 transfer requests waiting for offers at once, from the transfer page, the planner or an agent (429 `too_many_requests`), so one account cannot flood the companies;
  - a day out's words go into the note companies read; phone numbers, emails and links in them are taken out (the reviews' contact check).
- **The trip record** (`trip`, migration 0029) is written once: the plan as sent, and which request each part became. The requests point back to it (`trip_id`). The traveller's data export includes it; the purge after a deleted account blanks the day-out words in it and the notes of their requests.
- **Sample prices for long roads:** the sample companies price a road between the planner's towns with the planner's own formula (5 AZN per 28 km or so, at least 28 AZN, times the class), so the estimate on the page and the sample offers agree. Real companies price every road themselves.

## Not yet

- **One offer for the whole way.** The design says one driver can take the whole trip; for now each ride is its own request (the note says it is part of a planner trip). A company can answer all of them. A single offer covering every ride comes with the partner panel's trip view.
- **Choosing offers on the page.** The sent page shows offers and hotel answers as they come; choosing and paying for a real company's offer on the page comes with showing real companies' offers on the transfer page (next piece). Until then the account and the API show them.
- Offers by email: the design says offers also come by email; there is no offer email yet.
- Children's ages: the planner does not ask them; for hotels each child counts as 8 until the page asks.

## Change, 1 January 2027: a plan for each day inside a town

Del approved the planner's "day by day" pages (design thread "Design day planning inside the city"). They replace the
one-stop page: each stop opens day by day (`#days--<stop>.<day>--<plan>`, shared `#shared-days--`), and old plan
addresses still open. The design is served as it is.

- For each planned day that needs a driver (the design's "Driver for the day", not "I go on my own"), "Get offers for
  all" now sends one more request by the hour. It goes from that town on that day, starting when the day starts, for the
  hours the day takes rounded up to 2, 4, 8 or 10. The note lists the day's places. `dayTrips[].hours` is new (default 8,
  as a day out was before), and a trip may hold up to 20 of them.
- The page's own count of what it will ask for is the count that is sent (a test checks this).
- Samples, as the design says: sights, opening hours and prices outside Baku, and the day driver's estimate. Town maps
  are an OpenStreetMap stand-in until the Google key.
- Not yet: the town data loads with the page (about 96 KB gzipped). Loading one town's data only when it is opened can
  come later, when a real phone check asks for it.
