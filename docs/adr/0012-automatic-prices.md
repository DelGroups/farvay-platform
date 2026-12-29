# ADR 0012: A transfer company's automatic prices

Status: accepted, 2026-12-28. The luggage rule in it is a working default chosen by the coordinator; Del to confirm or change.
Del decided on 2026-12-29 that automatic prices may be on for real companies too: the database setting
`transfer.auto_price` is `on` (migration 0011 moves a database still on the first default, `sample_only`). Each company
still turns its own rules on; the luggage limit and the driver's luggage check after booking stay. `off` stops all;
`sample_only` limits them to sample companies.

## Context

The approved partner panel has "Automatic prices": a company sets its own rules (switch on or off, never below a price per
car type, a price per kilometre, the hours), and for a request that fits, its offer goes out in seconds, day and night.
Del's launch decisions (2026-12-24) make automatic pricing optional: companies opt in. Del's luggage rules (2026-12-28)
say the driver must see the number and size of the bags before giving a price. ADR 0009 records the working default for
automatic prices: a price goes out only within the luggage limit, and the driver confirms the luggage after booking.

## Decision

- Rules per company in the table `auto_price`, read and saved by the company's owner and office staff only
  (`GET`/`PUT /api/v1/partner/auto-prices`). Every change is an `auto_price.changed` event with who made it.
- Price: the road's kilometres times the company's price per kilometre, 5% less above 100 km (as the panel shows), never
  below the company's lowest price for that car type. These are the company's own numbers; Farvay's share is not in them.
- An automatic offer goes out, inside the transaction that creates the request, only when all of these hold:
  the rules are on and within their hours (Baku time); the road is known; the request has no special needs and no child
  seats (the company has not said it can provide them); no luggage item the driver must judge ("something else big");
  and the company has a car of the same type, the same level or better, new enough for the level, whose published
  luggage limit takes the stated people and bags. Otherwise the request waits for a person at the company, as before.
- The cars come from the company's fleet on the server (2026-12-29): only cars marked ready are used, and removing a car
  takes it out at once. A real company with no ready car cannot switch automatic prices on (so until the photo and paper
  check exists, real companies wait for it). Only a sample company with no cars listed may still send its cars with the
  rules. When the fleet changes, the new car list is kept as an `auto_price.cars_synced` event (actor `system`).
- An automatic offer is marked `auto` and its event has actor `auto:<company>`. When it is booked and paid, the company
  sees "Say that you have seen it" with the luggage, and confirms (`POST /api/v1/partner/bookings/{id}/luggage`,
  `{ fits: true }`, sets `booking.luggage_confirmed_at`, event `booking.luggage_confirmed`). Anyone on the company may
  answer, the driver too. `{ fits: false }` is recorded for support, who follow the luggage rules (another car only with
  the traveller's consent in the app, or a replacement). It does not change the booking by itself.
- Requests with fixed prices are booked at once and get no automatic offers.

## Not yet

Reminding a company that has not confirmed the luggage, support's view of "does not fit", the company saying which needs
it can meet (then those requests can be priced automatically too), and the fleet on the server.
