# ADR 0024: Stops, return trips and a car by the hour

Status: accepted, 2026-12-31. Builds on ADR 0005 (transfers) and ADR 0012 (automatic prices). The shapes come from the approved transfer pages (Del approved the transfer additions on 2026-12-25).

## Decision

- **One request, one price for the whole trip.** A transfer request can have up to **2 stops** (each with a 15, 30 or 60 minute wait), a **return trip** (`returnAt`, 1 hour to 30 days after the first pickup, optionally the same driver), or be a **car by the hour** (`kind: "hourly"`, 2, 4, 8 or 10 hours, 20 km an hour included, optionally outside the city; no "to", no stops, no return). The company prices all of it in one offer; the traveller pays one booking. A second request is not created for the way back.
- **Companies see the whole shape** before they price: the stops and waits, the return time and the same-driver wish, the hours. The site's fixed price is shown to them only for a plain one-way road.
- **Fixed prices and automatic prices stay for plain one-way rides.** `mode: "fixed"` with a shape is refused (422 `no_fixed_price`), and a company's automatic price rules skip it (`trip_needs_a_person`): the rules price kilometres, not waiting or hours.
- **The sample companies** price shapes as the approved page shows (1.9 times one way for both ways, 10 AZN a stop up to 30 minutes and 15 above, 18 AZN an hour for a sedan, 28 for a van, at the level's factor, 20% more outside the city), so the page and the server agree. These are sample numbers, not Ride2Room's.
- The free cancellation time, the hold and the payment are unchanged: they follow the first pickup.

## Not yet

- The driver's ride steps (on the way, arrived, on board, done) cover the whole booking; a return trip has no separate steps for the way back yet. The driver marks it done at the end.
- Ride now, promo codes and pay on site are still samples on the page.
