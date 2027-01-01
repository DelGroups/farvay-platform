# ADR 0036: Event tickets (concerts, theatre, shows for children)

Status: accepted (design approved by Del 2027-01-01; built as a sample programme)

## Context

Del asked for our ticket section to follow the city ticket seller's structure: fixed prices set by the seller, no offers
(ADR 0034). Sights and the boat were already on the site (ADR 0011). Events need what sights don't: dates and times
(sessions), price bands, a seat plan with one ticket per seat, seats kept while the buyer types, and a cancellation rule
per event that can give back only part of the price. Del approved the event page design on 2027-01-01
(`designs/events.html`, source in the project's `ride2room-pages/events/`).

## Decision

- The approved page is served as it is at `/baku/events` (ADR 0004), with `public/live/events.js` connecting its steps to
  the API. `/baku/events/<id>` is a plain link that opens the event's step.
- The programme (`lib/event-data.ts`) is the design's sample: eight events, halls, bands, areas and rules, all invented.
  Every event comes from the `city-seller` stand-in (ADR 0034). Nothing names a real seller.
- The design works out the "already sold" sample seats in the browser; `lib/events.ts` does the same on the server and a
  test checks seat by seat that both agree. Seats sold through Ride2Room are taken on top of them.
- Orders reuse the ticket orders (`ticket_order`, `ticket_item` with `kind = 'event'`, `ticket_payment`), so paying,
  reading, My trips, export, admin reports and cancelling stay one flow. Migration 0035 adds to `ticket_item`:
  `kind`, `seat` (seat id or area id; one row per ticket), `cancel_until` (null: cannot be cancelled) and `refund_pct`.
- `POST /api/v1/events/orders` keeps the seats for `event.hold_minutes` (10) under one advisory lock per date, so two
  people cannot take the same seat or the last place in an area. The name and email can come later with
  `POST /api/v1/events/orders/{id}/details`. The pay page refuses (409 `details_needed`) until they are in; if a gateway
  still reports money taken before them, it goes straight back (`refunded`, reason `details_missing`), no tickets.
- The page keeps the seats for real when the buyer presses Continue; its clock then shows the server's time.
  The design's "jump to the last 10 seconds" button is hidden on the site.
- Cancelling a paid order: every ticket must be before its own `cancel_until`; a sight or the boat gives all its price
  back, an event ticket gives back `refund_pct` of its price, rounded down per ticket to the qəpik (at most one qəpik
  per ticket in Ride2Room's favour). The payment becomes `refunded` (all back) or `partly_refunded` (with `refunded_minor`);
  if nothing goes back it stays `captured` with a `payment.kept` event. Admin money and reports read `refunded_minor`.
- At most 6 tickets in one order, one event date per order (the design's rules).
- Before real sellers (security review): cap unpaid held seats per caller (user and hashed address, e.g. 12) so a script
  cannot keep a hall "taken"; never send tickets or notices to the typed guest email, only to a verified sign-in address.

## Not yet

- Real events come from the seller's catalogue once a contract exists. Until then the sample programme rolls: each date
  is a number of days from today in Baku (`lib/events.ts` `sessionsOf`), as the approved page does it. The page's first
  list, its JSON-LD and `events.md` are drawn for today on each visit (`lib/event-page.ts`, with the design's own
  events.js). Orders keep the real date and time, so a booked seat stays on its date. An order may send the `day` it saw;
  after midnight in Baku a session number points at the next date, so a different `day` is refused with
  409 `session_moved` and the page draws its dates again.
- `public/assets/events/data.js` and `events.js` now run on the server too (to draw the page for today). A new import
  of those files is server code and needs review, and `data.js` must never hold text from users or partners.
- Before `ALLOW_INDEXING=1`: the sample events must leave the JSON-LD (or be marked as samples), so search engines
  don't list invented shows with fresh dates every day.
- The seat plan is drawn by the page's script; agents read every seat with its label from `GET /api/v1/events/{id}` and
  from `events.md`. A server-drawn seat plan in the HTML is a follow-up.
- Open for Del: how the ticket reaches the buyer, real seat plans from the seller, several events in one order,
  wheelchair places, a link to the event page from the sights page and the menus (needs a design decision).
- Before a real seller: the rules in ADR 0034 (calls outside the transaction, one seller per order, retries).
