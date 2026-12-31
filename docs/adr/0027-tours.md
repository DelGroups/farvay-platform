# ADR 0027: Tours from Baku

Status: accepted (2027-01-01 Baku time). The tour pages (W13) and their rules were approved by Del.

## Decision

The approved tour pages are served as they are at `/baku/tours` (ADR 0004), with one script (`public/live/tours.js`) that
connects them to the API. A tour is booked in one of two ways, as the pages show:

- **Small group.** Fixed days, a fixed price per seat, paid at once on the payment provider's page (the sandbox until Del
  names the gateway). Seats are counted under a lock (`pg_advisory_xact_lock` on tour and day): the page's sample number
  of people already booked plus what Ride2Room sold (paid, or waiting for payment within 15 minutes). Booking as a guest
  is allowed, as for tickets.
- **Private.** A request to tour companies (SUV up to 3 people or van up to 6, because the guide takes a seat; the hotel
  or street where the car comes). Companies answer within 6 hours with their own price; an offer stays open for 24 hours.
  The traveller chooses one, which fixes the price and opens the payment (15 minutes; if it lapses, the request goes
  back to its offers). Private requests need an email-code sign-in, so the offers wait in the account. A traveller keeps
  at most 10 private requests open.

Rules approved with the pages, enforced on the server:

- Free to cancel until 24 hours before a day tour starts, 3 days before a tour with a night: all the money back (approved
  with the pages). After that a paid tour can still be cancelled, with nothing back: a working default, Del to confirm;
  like tickets, it becomes each real tour company's own rule once they join.
- Children up to 11 pay half (rounded up) in a group.
- Khinalig and Ganja/Goygol go only from April to November.
- Bags by number and size are required on every tour (or "no suitcases" said outright). Private: within the car's limit
  (SUV 10 points, van 14, the page's points). Group: one medium suitcase each, no skis, golf bags or bikes.
- Words the traveller writes for a company have phone numbers, emails and links taken out.

Every change is an append-only event (`tour_booking`, `tour_payment`, `tour_offer`). A repeated POST with the same
Idempotency-Key is answered with the first answer (the shared idempotency table), so a retried private request makes no
second request. Tables: `tour_booking`,
`tour_offer`, `tour_payment` (migration 0030). Export includes tour bookings and their offers; deleting an account wipes
the name, email, pick-up place and note after 30 days.

## Samples

All prices, the three companies (Silk Gate Travel, Old Road Tours, Highland Days, `provider.sample = true`), group days
and seats, and the meeting point at Baku railway station are the page's samples. The sample companies answer private
requests at once while the setting `tour.sample_answers` is on. Real tour companies must replace them before customers
can book.

## Not yet

- A tour company's panel and API to see requests and send offers (real companies cannot answer yet).
- The check that a group has at least 4 people. Working default, Del to confirm: 48 hours before the start (the day
  before for the latest bookings), a group with fewer than 4 people is called off by Ride2Room; every paid traveller is
  told by email and on the booking, gets all the money back at once, and may instead move to another day of their own
  choice. Until this is built, paid travellers in a thin group are not told.
- Emails for new offers and for the booked tour; support cases about a tour (the "Something is wrong" form lists only
  transfers, hotels and tickets).
- Changing the day or the number of people after booking.
