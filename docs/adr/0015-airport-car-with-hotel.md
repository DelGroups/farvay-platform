# ADR 0015: The airport car booked with a hotel stay

Status: accepted, 2026-12-31. Built from the approved hotel page (Del approved it on 2026-12-25 and approved building everything on 2026-12-28). The "Flight number" field is the coordinator's pick, Del can change it.

## Decision

- The approved details step has "Bring me from the airport": a private car for up to 3 people at 28 AZN, a van for up to 7 at 45 AZN. These are the fixed airport prices of the Economy sedan and van (`lib/transfers.ts`, road `gyd-city-centre`), so the hotel page and the transfer page always agree. More than 7 people cannot add the car (422 `too_many_for_car`); they book a transfer.
- The page adds one field under the switch, "Flight number" (a serve-time addition to the approved page, `public/live/hotels.js`). It is needed when the car is on, so the driver can follow the flight; the time of the ride follows the landing.
- `POST /api/v1/hotels/bookings` takes `airportCar: { flight }`. The car is stored on the booking (`car`, `car_minor`, `flight`, migration 0019) and paid in the same payment as the room: room (unless paid at the hotel) plus car. A stay paid at the hotel with a car now takes the car online instead of only checking the card.
- When the stay is confirmed (at once, or when the hotel says yes), the car becomes a normal ride for the fixed-price transfer company: a request, an offer and a booking, already paid (`ride_booking_id`). The company's panel, the driver's steps and the traveller's trip page work as for any ride. No second card payment is made; the money stays on the hotel payment, and the ride's `booking.paid` event names it.
- Cancelling the stay cancels its ride. The car's money comes back if the cancel comes before the transfer rule's free hours before the arrival day (`transfer.free_cancel_hours`); after that the car is kept. The room keeps its own rule.
- A declined or expired stay never books a ride, and the held money is let go as before.

## Not yet

- The approved hotel form does not ask for the number and size of bags, which Del's luggage rule asks for every transfer. Until the page asks, the driver confirms the bags when meeting the guest. To ask Del.
- The landing time comes from the flight once a flight data service is chosen; until then the ride shows midday of the arrival day and the flight number.
- Admin money shows the car inside the hotel payment; a split by service comes with the money reports.
