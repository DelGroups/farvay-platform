# ADR 0048: The car's own photos in a ride offer

Status: accepted, 2027-01-01. Part of Del's offers rule (2027-01-01): before choosing, the traveller opens each offer in full and sees the car.

## Decision

- **A company can name one of its listed cars on an offer** (`offer.car_id`, `carId` in `POST /api/v1/partner/requests/{id}/offers`). It must be the company's own car, not removed, of the type asked for and of the level asked for or better. Then the car's own model and year go on the offer, whatever was typed. Automatic prices from price rules name the car the rule picked. The panel sends the car the company chose.
- **The traveller sees that car's checked photos:** only when the team marked the car ready (ADR 0019), only photos the team passed, and only outside and inside shots (front corner, back corner, whole side, straight front, front seats, back seat, boot), never the charger close-up or the car papers. They come as `car.photos: [{name, url, width, height}]` on each offer, and are empty otherwise.
- **Each photo link works only for the traveller whose request the offer answers** (`GET /api/v1/transfers/offers/{offerId}/photos/{photoId}`, signed in, private, never cached by shared caches). Another traveller, a guess or a papers photo gets "not found". A new photo the team asks again for sends the car back to the check, and then no photo shows until it is ready again.
- **On the page:** an offer with photos shows two of them in the list and on the offer page, with the gallery of all of them. An offer without photos shows no gallery, never the sample car's.

## Not yet

- Number plates: before booking a traveller sees only the shots without one (whole side, front seats, back seat); the corners, straight front and open boot stay out (coordinator's choice 2027-01-01, easy for Del to change). Showing every shot after booking, or blurring plates, comes later. The team's photo check asks again for a whole-side shot where the plate can be read.
- The app reads the same `car.photos` field (apps thread told).
