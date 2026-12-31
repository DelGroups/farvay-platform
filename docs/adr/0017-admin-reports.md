# ADR 0017: Admin reports from real bookings and payments

Status: accepted, 2026-12-31. Built from the approved admin panel's Reports page (Del approved the panel on 2026-12-25 and building everything on 2026-12-31).

## Decision

- Owners and the money team see the last 30 days (`GET /api/v1/admin/reports`); support and content do not.
- The way to a booking starts where the server sees it: asked for a price or started a booking (transfer requests, better-price questions, hotel bookings, ticket orders), started to pay (payments made), booked (paid rides, confirmed stays, paid ticket orders). Visits and searches need web analytics, which is not set up; the page says so instead of showing made-up numbers.
- Money by service is what travellers paid online minus what went back. Stays paid at the hotel are counted as bookings, not money, and the page says how many.
- "Ride2Room kept" is an estimate from the share rules in the database (`share.car`, `share.room`, `share.tick`); until Del sets them it says "Share not set". No business number is in the code.
- Partners: bookings won in the period, rating, and complaints (support cases travellers opened about that partner's bookings, ADR 0016).
- No traveller's name, email or phone is in the report. "Download the table" makes a CSV in the browser from the same numbers; a cell that starts like a formula is kept as text.

## Not yet

- Web analytics for visits and searches (needs a privacy-friendly analytics choice).
- Real payouts and what Ride2Room actually kept come with the payment provider.
