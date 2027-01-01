# ADR 0035: A transfer company's price rules and days off

Status: accepted, 2027-01-01. Del approved the new partner panel (third version) for building on 2027-01-01 12:30 Baku
("for now"), on condition that its look matches the site. Its "Prices" screen replaces the single set of automatic
prices of ADR 0012 with a list of rules.

## Context

In the new panel a company writes price rules: where (from and to areas, also the other way round), how far (shortest
and longest trip), how much per car class (start + per km with a "never below", or one fixed price), extras (night %,
return %, child seat, name sign), when (weekdays, hours, notice) and with which of its own cars. Every request then has a
price ready to send, and with automatic offers switched on it goes out by itself. Days off stop prices on those days.

## Decision

- One row per company in `price_rules` (the ordered list of rules and the days off, as JSON), read and saved whole by the
  company's owner and office staff only (`GET`/`PUT /api/v1/partner/price-rules`). Every save writes the whole list to
  the history (`price_rules.saved`, with who saved it), so the row is only the current copy. A row that no longer
  parses gives no rules, never a wrong price.
- At most 30 rules and 100 days off. A rule may name only the company's own listed cars.
- Areas: the airport, Baku city, Absheron (which holds the city and the airport) and anywhere in Azerbaijan. Known places
  are placed in an area on the server (`areaOf`); an unknown place or road gives no price.
- The first rule in the company's order that fits gives the price. A rule fits when it is on; both ends of the trip are in
  its areas (either way round if it says so); the road's kilometres are within its range; the pickup's weekday and time
  (Baku) are within its days and hours (hours that end before they start, such as 22:00 to 06:00, run over midnight); the pickup is at least its notice away; the day is not a day off; and one of its
  cars is ready, of the asked type, at least the asked level, new enough for it, and takes the people and the bags.
- Price in whole AZN: each leg is the fixed price, or the larger of "never below" and start + km x per km, plus the night %
  when that leg starts at night (22:00 to 06:00 Baku; the way back is judged by its own return time); a return booked too
  is the sum of both legs less the return %; each child seat adds the seat price on each leg; rounded once at the end.
- The car is the company's cheapest fitting car, which can be a higher level than asked (a comfort car for an economy
  request). The price is then that higher class's price, because that is the car the company sends. The name sign price is stored but not applied until travellers can ask for a sign. Stops and hours are
  priced by a person.
- The server works out the price for each open request (`fromRules` on `GET /api/v1/partner/requests`). The panel shows
  it; it never decides the price itself. The panel's "Try your prices" is only a preview.
- Automatic offers: the company's switch stays `auto_price.on`, and Ride2Room's own switch `transfer.auto_price` still
  applies (ADR 0012). A company with at least one rule is priced by its rules; one without rules keeps the ADR 0012
  formula. Automatic offers still go only for a plain one-way trip, with no special needs and no item the driver must
  judge, within the car's luggage limit; the driver confirms the bags after booking (ADR 0009). Child seats are allowed
  now, because the rule has a seat price.

## Consequences

- Companies decide their prices in detail; Ride2Room's share is never in these numbers.
- Later: a rule per traveller level, a price per stop and per waiting hour, the name sign once the request form asks for it,
  and the "range travellers book most" guide once enough real bookings exist.
