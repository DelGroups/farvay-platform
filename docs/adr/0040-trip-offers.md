# ADR 0040: Offers on the trip plan, and one price for the whole way

Status: accepted (Del approved the planner designs "choose offers on the plan" and "one price for the whole trip" on 2027-01-01, with three rules: cancelling one ride gives back only its share; prices hold 2 days; part of a trip can be paid first).

## Context

The trip planner (ADR 0026) sends every car part of a trip as an ordinary transfer request and every Baku stay as a hotel price request. Travellers then had to open each ride on the transfer page. The approved design lets them choose an offer for every part on the plan itself, lets one company price the whole way, and pays several parts on one page.

## Decision

- **Part names.** The planner sends its own name for each part (`r0` ride, `d0.1` driver for a day, `t0.1` day out, `h0` hotel) with the trip. The trip keeps `plan.keys` (request id to part name) and `plan.stays[].k`, so offers land on the right row.
- **Whole way.** A company's price for the whole way is a `way_offer` row (total, whole-manat shares per part that add up to the total, car, note) plus one ordinary `offer` per part at its share, marked `offer.way_offer_id`. Holding, paying, the ride day, reviews and cancelling stay exactly as for one ride, so cancelling one ride gives back only that ride's share (Del's rule 1). Left out, the shares follow the company's own rule prices for each part (largest remainders, so they add up exactly).
- Parts of a way are taken together or not at all: a way part cannot be held alone (409 `way_part`), it is not listed on the transfer page, and it is not the company's single price for that ride. "Offer each part on its own too" sends ordinary offers beside it.
- Choosing the whole way closes the single car offers and the other way round, through the existing request states: a paid part books its request, so nothing else on it can be taken, and a way is shown only while every part it covers is still open. A new way price from the same company replaces its old one. It cannot be taken back while a traveller holds a part.
- **Prices hold 2 days** (Del's rule 2): offers on a trip's requests and way offers end at `trip.price_hold_hours` (48) after sending, or earlier when the request closes. A chosen offer that ends before payment shows as ended on the plan.
- **One payment page for several parts** (Del's rule 3, partial payment allowed): `POST /api/v1/trips/{id}/book` holds every chosen part (cars through `holdOffer`, Baku hotels through the hotel booking with the price answer) in one transaction and gives back `/pay/sandbox/group/{group}`. Each booking keeps its own payment row, tied by `payment.group_id` / `hotel_payment.group_id`. The sandbox page sends one signed notice per part through the same checks as a real gateway (ADR 0023). A real gateway will take one charge. Before that goes live, the group needs its own ledger line, with per-part refunds against it.
- The ready-filled percent below the parts for a whole-way price is a setting (`trip.way_less_percent`, 10). It is only a suggestion in the company panel.
- Hotels outside Baku are not on Ride2Room yet. Their rows show "No hotel answers here yet" (`none[k]`).
- Each ride of a way is checked for driver clashes when it is given to a driver, as any ride is (ADR 0035).

## API

- `GET /api/v1/trips/{id}/offers`: the plan's parts, offers, way prices, booked parts (`done`, `wdone`). Only the trip's own traveller gets it, anyone else a 404.
- `POST /api/v1/trips/{id}/book` `{parts:[{k,id}], way, passengerName, passengerPhone}` with an Idempotency-Key.
- `GET /api/v1/partner/way/requests`: trips with two or more open car parts the company can see (work area and the demo rule apply), each part with the price from the company's rules.
- `POST /api/v1/partner/way/requests/{tripId}/offers` `{total, shares?, carModel, carYear, note, single?, luggageChecked:true}`. `DELETE /api/v1/partner/way/offers/{id}`. Owner or office staff only.

## Consequences

Migration 0039: `way_offer`, `offer.way_offer_id`, `payment.group_id`, `hotel_payment.group_id`. No money logic changed for single rides.

## Review notes

- A whole-way price can't be taken back or replaced while a traveller holds or has paid any of its parts. The check and the change run under the same row lock on `way_offer` that booking takes.
- Every part gets at least 1 AZN. A share is what that part costs on its own, because a traveller may later cancel some parts within their free time and keep the others. The panel should say this to companies the next time its design changes.
- The way counts as taken only once every part is paid. If only some parts of a group go through, the paid parts stay, and the traveller can pay the rest from the plan while the price holds. **Before a real gateway:** charge the whole group once (one charge, or authorise every part and then capture), so half a way can't be paid.
- Companies in the area see the trip's towns and nights, so that they can price the driving days. This is new itinerary data going to companies. The privacy notice should say that a trip request shares its towns, dates and nights with the companies that may price it.
