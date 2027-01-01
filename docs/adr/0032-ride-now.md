# ADR 0032: Ride now

Status: accepted (2027-01-01). Builds on ADR 0006 (transfers), 0012 (automatic prices), 0028 (real offers on the page).

## Context

The approved transfer page has a "Ride now" path: choose a car, "Request this car", "Asking the nearest driver", then
the driver is coming; "No car is near you right now" when nobody answers. Same price day and night, free to cancel for
a short time. Until now the page only played the design's sample. There is no live map of free cars yet (that needs
the Google Maps key and drivers' phones reporting where they are), so "nearest" cannot be worked out today.

## Decision

- A request has a `mode` column (migration 0031): `offers` (default), `fixed` or `now`.
- `POST /api/v1/transfers/requests` with `mode: "now"` needs no `pickupAt`. It is one way, no stops, on a road with a
  fixed price (else 422 `no_ride_now`). The server sets the pickup to now plus the design's minutes for the class
  (Economy sedan 4 ... Premium van 16, `lib/ride-now.ts`) and gives companies 2 minutes to take it.
- The price is the site's fixed price. A company takes the ride by sending exactly that price with the luggage
  confirmed (the driver sees every bag by size first, Del 2026-12-28); another price is 422 `ride_now_fixed_price`.
  Only the first company gets it: decided under the request's row lock, a second gets 409 `ride_now_taken`.
- One lock decides: holding an offer, a company taking a Ride now and stopping a request all take the request's row
  lock first. A hold needs the request open and the offer still active (a withdrawn offer cannot be held or paid);
  a company cannot take a ride whose traveller already holds (in time) or paid a yes.
- Automatic prices do not answer Ride now, because nobody would have looked at the bags.
- Sample companies stand in for "the nearest driver": the first sample company that meets the needs says yes after
  3 seconds, like the fixed price does today. A real company that takes the ride before the traveller chooses replaces
  the sample's yes (the sample offer is withdrawn, with an event).
- Free to cancel for 5 minutes from the yes (2 minutes of asking plus time to pay), then the driver is on the way.
  The page's note says "2 minutes"; we give a little more because a real booking is paid first. Easy to change.
- New `POST /api/v1/transfers/requests/{id}/cancel`: the traveller stops a request still waiting ("Cancel, free").
  Only the sender (404 for anyone else), nothing owed; its offers are withdrawn (with events) and a real company that
  had taken a Ride now is emailed at once; a booked request is cancelled through its booking.
- The page: "Request this car" checks the luggage (the design's own check), signs in with the request card's email
  code if needed, sends the request, follows the offers and, on the first yes, goes to the payment; after paying the
  trip page follows the ride. With no yes in 2 minutes it shows "No car is near you right now".
  **Change from the design:** the design went straight to "the driver is coming"; a real booking is paid first, so
  the payment step comes between. To report to Del.
- No offer email for Ride now: the traveller's page is already waiting.

## Not yet

- Real "nearest": free cars' positions, asking the nearest company first and then the next (needs the Maps key and
  driver phones).
- A Ride now screen in the partner panel (no approved design): companies take it through the API or the requests list.
- Sample companies must not answer real travellers before launch (the same follow-up as the fixed price).
