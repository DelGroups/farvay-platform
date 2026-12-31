# ADR 0014: Hotels and ticket sellers answer in the partner panel

Status: accepted, 2026-12-31. Built from the approved partner panel (Del approved it on 2026-12-25 and approved building it on 2026-12-28). The hotel rules are the approved hotel rules of ADR 0007.

## Decision

- A hotel or ticket company is a `provider` with `service` `hotel` or `ticket` and a `listing`: the id of the hotel in `lib/hotels.ts` or the place in `lib/ticket-data.ts` it sells. One company per listing (unique). The catalogue stays sample data until real sellers join, behind the same functions.
- Every call checks, on the server, that the signed-in person is on that company and that the booking or question is for that company's own listing. Another hotel's booking looks like no booking (404). Only the owner and the front desk (`staff`) can answer.
- A hotel that answers within 30 minutes says yes or no in its panel (`POST /api/v1/partner/hotel/bookings/{id}/answer`). Yes takes the amount held on the card; no lets it go and the guest is shown other hotels. This uses the same code as before (`hotelAnswer`), now with the hotel's own person as the actor in the event.
- While the hotel decides, it sees the guest's first name only, as the approved panel shows; the full name comes with the yes. It never sees the guest's email or phone.
- "Ask for a better price": once a hotel's company has joined, no sample answer stands in for it. The question waits up to two hours for the hotel (`GET /api/v1/partner/hotel/price-questions`). The hotel sends a lower total for the stay, or says there is none (`POST /api/v1/partner/hotel/price-questions/{id}`). A lower price must be lower than the shown one, is held for the traveller for the same time as before, and is recorded as an event (`price_offer.lower_price` or `price_offer.no_lower_price`). An answer cannot be changed.
- Sample companies for tests only: `PARTNER_DEMO_HOTEL_EMAIL` opens "North Wind Hotel (sample)", a hotel that answers within 30 minutes.

## Not yet

- Rooms, prices a night and free rooms typed in the panel ("Rooms and prices"): the page still shows the design's sample table, because prices still come from the catalogue.
- Check-in and check-out steps, and "no room for a confirmed guest": support handles these by hand for now.
- Ticket sellers: their times, seats, orders and the ticket check at the door (next change).
