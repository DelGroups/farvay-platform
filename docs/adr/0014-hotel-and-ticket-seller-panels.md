# ADR 0014: Hotels and ticket sellers answer in the partner panel

Status: accepted, 2026-12-31. Built from the approved partner panel (Del approved it on 2026-12-25 and approved building it on 2026-12-28). The hotel rules are the approved hotel rules of ADR 0007.

## Decision

- A hotel or ticket company is a `provider` with `service` `hotel` or `ticket` and a `listing`: the id of the hotel in `lib/hotels.ts` or the place in `lib/ticket-data.ts` it sells. One company per listing (unique). The catalogue stays sample data until real sellers join, behind the same functions.
- Every call checks, on the server, that the signed-in person is on that company and that the booking or question is for that company's own listing. Another hotel's booking looks like no booking (404). Only the owner and the front desk (`staff`) can answer.
- A hotel that answers within 30 minutes says yes or no in its panel (`POST /api/v1/partner/hotel/bookings/{id}/answer`). Yes takes the amount held on the card; no lets it go and the guest is shown other hotels. This uses the same code as before (`hotelAnswer`), now with the hotel's own person as the actor in the event.
- While the hotel decides, it sees the guest's first name only, as the approved panel shows; the full name comes with the yes. It never sees the guest's email or phone.
- "Ask for a better price": once a hotel's company has joined, no sample answer stands in for it. The question waits up to two hours for the hotel (`GET /api/v1/partner/hotel/price-questions`). The hotel sends a lower total for the stay, or says there is none (`POST /api/v1/partner/hotel/price-questions/{id}`). A lower price must be lower than the shown one, is held for the traveller for the same time as before, and is recorded as an event (`price_offer.lower_price` or `price_offer.no_lower_price`). An answer cannot be changed.
- The traveller's sandbox payment page no longer answers for a hotel whose company has joined: only the hotel can.
- A hotel sees the bookings made since its company joined; guests from before stay with Ride2Room's support.
- A ticket seller sees its next ten days: paid guests, orders, money, seats left and how many are already in, per time (`GET /api/v1/partner/tickets/departures`). No names in the list.
- At the door the seller types the code under the ticket (`POST /api/v1/partner/tickets/check`). A paid ticket for its own place and today is let in once (`ticket_item.used_at`, migration 0018, and a `ticket.checked_in` event); a used one says when; one for another day says which. A code for another place, another seller or an unpaid order gets the same "not known" answer, so codes cannot be probed. The seller sees the first name on the order and the tickets, never email or phone.
- Sample companies, only on a test server that accepts sample codes (so a sample can never take a real seller's listing): `PARTNER_DEMO_HOTEL_EMAIL` opens "North Wind Hotel (sample)", a hotel that answers within 30 minutes; `PARTNER_DEMO_TICKET_EMAIL` opens "Bay Cruises Baku (sample)", the evening bay cruise.
- Giving a real company its listing will be an admin action with a fresh device check and an event (the listing grants guest names and taking payment); a second company for the same listing is refused.

## Not yet

- Rooms, prices a night and free rooms typed in the panel ("Rooms and prices"): the page still shows the design's sample table, because prices still come from the catalogue.
- Check-in and check-out steps, and "no room for a confirmed guest": support handles these by hand for now.
- Times and seats typed by the seller: seats are still the sample boat's numbers.
- Reading the code with the phone camera: the seller types it for now.
