# ADR 0045: Offers in full, side by side, with reviews for every service

Status: accepted, 2027-01-01. Builds on ADR 0009 (reviews after a ride), ADR 0025 (public reviews) and ADR 0027 (tours).

## Context

Del tried the app (2027-01-01) and asked, for every service except perhaps tickets: the traveller sees all offers, opens each one in full before choosing, compares them, and reads what earlier travellers wrote about the company. The transfer page already does all three (approved design, ADR 0028). Tour companies and hotels had no reviews of their own, and the tour offers could only be chosen.

## Decision

- **One review table for rides, tours and hotel stays.** `review.kind` says which (`ride`, `tour`, `hotel`) and `review.booking_id` is that booking's id, so the column no longer has a foreign key to rides; the key is (kind, booking_id) (migration 0045). The company a review is about is saved on it when written, and ratings count by that company only. Everything built on reviews keeps working for every kind: the company's list and answer (ADR 0009), the public list and rating (ADR 0025), the reported list (ADR 0018), the purge and the copy of the traveller's data.
- **Who may write, and when** (the same "once, only the traveller who went" rule as rides):
  - a tour once its last day has passed in Baku after it was paid, about the company whose offer was chosen. A small group tour has no one company yet, so it has no review;
  - a hotel stay from the check-out day once the hotel said yes, about the company that sold the stay: the one holding the hotel on Ride2Room when the stay was booked. A list hotel that has not joined, or a stay booked before its company joined, has no company to review (its page keeps the list's own score). Like Booking.com, a confirmed "pay at the hotel" stay can be reviewed from check-out day even if the guest did not come; once a no-show state exists it is left out.
- **"What was good" per kind.** Hotels use the approved account page's choices (Quiet, Clean, Kind people, Good breakfast, Close to everything, As in the photos). Tours use Good guide, On time, Comfortable car, Good stops, Worth the price, Good English (working default, easy to change). "Did the car look like its photos" is asked about rides only.
- **API:** `GET`/`POST /api/v1/tours/bookings/{id}/review` and `/api/v1/hotels/bookings/{id}/review`, the same body as rides. `GET /api/v1/me/trips` marks each past trip `review: can | done` with `reviewLink`. `GET /api/v1/companies/{id}/reviews` also takes a hotel's id and finds the company that sells it, and each review says its `kind`.
- **The account page** shows "Write a review" on a past tour or stay that can be reviewed and opens the approved review page (W29) for it; a tour gets "How was the tour?" and the tour choices.
- **The tour offers page**: each offer opens in full ("See the whole offer and reviews": price, open until, free cancel, and what travellers wrote about the company, loaded when opened), and "Compare" on two or three offers shows them side by side with a Choose button under each. Built from the approved tour page's own parts and the transfer page's compare pattern; no new look.
- **Hotels side by side**: each hotel already opens in full with its rooms and reviews; "Compare" on two or three hotels in the results shows them side by side above the list (price for the stay, a night, stars, guests' score, where, room, breakfast, free cancel, pay at the hotel, how fast it is confirmed), each with a way into its page.
- **Sample companies** show labelled sample words ("Sample traveller, Month Year", `sample: true`) until real travellers write; they never count in a rating. The car companies' words are the approved transfer page's own; the tour companies' are new (`lib/sample-reviews.ts`).

## Not yet

- The checked car photo in a ride offer (asked by the apps thread).
- A review counts as soon as it is written; tying it to the service time is still open (ADR 0025).
