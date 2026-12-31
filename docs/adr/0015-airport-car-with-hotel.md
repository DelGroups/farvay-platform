# ADR 0015: The airport car booked with a hotel stay

Status: accepted, 2026-12-31. Built from the approved hotel page (Del approved it on 2026-12-25 and approved building everything on 2026-12-28). The "Flight number" field is the coordinator's pick, Del can change it.

## Decision

- The approved details step has "Bring me from the airport": a private car for up to 3 people at 28 AZN, a van for up to 7 at 45 AZN. These are the fixed airport prices of the Economy sedan and van (`lib/transfers.ts`, road `gyd-city-centre`), so the hotel page and the transfer page always agree. More than 7 people cannot add the car (422 `too_many_for_car`); they book a transfer.
- The page adds, under the switch and only while it is on, "Flight number" and the number of bags of each size, with the transfer page's sizes (serve-time additions to the approved page, `public/live/hotels.js`). Both are needed, so the driver can follow the flight and sees every bag (Del's luggage rule of 2026-12-28; the coordinator read it as covering this car). The bags must fit the class's published maximum (`transfer.capacity`), as on the transfer page; luggage that does not fit is refused with a reason (422 `over_capacity`) and the guest books a transfer with a bigger car instead. The page tells the guest that their name and phone go to the driver.
- `POST /api/v1/hotels/bookings` takes `airportCar: { flight }`. The car is stored on the booking (`car`, `car_minor`, `flight`, migration 0019) and paid in the same payment as the room: room (unless paid at the hotel) plus car. A stay paid at the hotel with a car now takes the car online instead of only checking the card.
- When the stay is confirmed (at once, or when the hotel says yes), the car becomes a normal ride for the fixed-price transfer company: a request, an offer and a booking, already paid (`ride_booking_id`). The company's panel, the driver's steps and the traveller's trip page work as for any ride. No second card payment is made; the money stays on the hotel payment, and the ride's `booking.paid` event names it.
- The ride is cancelled only with the stay: cancelling the ride alone is refused (409 `cancel_with_stay`), because its money is on the stay's payment. A stay whose car already has the guest on board cannot be cancelled (409 `ride_under_way`), as for any ride.
- Cancelling the stay cancels its ride. The car's money comes back if the cancel comes before the transfer rule's free hours before the arrival day (`transfer.free_cancel_hours`); after that the car is kept. The room keeps its own rule.
- A declined or expired stay never books a ride, and the held money is let go as before.

## Not yet

- The ride goes to the sample fixed-price company, like every fixed-price ride today. A real fixed-price company must take it before real travellers come (their name and phone go to it).
- Special items (stroller, wheelchair, skis) are not on the hotel page's car yet; the transfer page has them.
- When a car is kept after a late cancel, an event or share for the company that is owed it comes with payouts.
- The landing time comes from the flight once a flight data service is chosen; until then the ride shows midday of the arrival day and the flight number.
- Admin money shows the car inside the hotel payment; a split by service comes with the money reports.
