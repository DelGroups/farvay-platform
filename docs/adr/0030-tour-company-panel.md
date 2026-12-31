# ADR 0030: Tour companies answer private requests, and tour emails

Status: accepted (2027-01-01)

## Context

ADR 0027 built tours with sample companies answering private requests at once, and listed as not yet built: a tour
company's panel and API, and the emails for new offers and booked tours. Real tour companies could not answer.

## Decision

- A company whose `provider.service` is `tour` uses three partner calls (same sign-in as the partner panel):
  - `GET /api/v1/partner/tour/requests`: private requests still taking offers, for days from today, made since the
    company joined, each with the company's own offer. The traveller shows as a first name; the pick-up place, the full
    name and the email are not shown.
  - `POST /api/v1/partner/tour/requests/{id}/offers`: one price for the whole tour per request (`409 already_offered`
    after), with what it includes (tickets, lunch, car year, guide languages, a short note). Only the owner or office
    staff. The guide must speak the language the traveller asked for. Phone numbers, emails and links are taken out of
    the note. The offer stays open for `tour.offer_hours` (24). An event is written.
  - `GET /api/v1/partner/tour/bookings`: tours the company won once paid, with the full name and pick-up place; a
    paid tour the traveller cancelled stays in the list with the first name only. Never the email or phone.
- The traveller sees a real company's offer beside the samples, marked not sample, and chooses as before.
- Emails (sent after the change is saved; a failed email never undoes it):
  - a new private request: to the owners and office staff of every real tour company (no name, no contact);
  - a new offer from a real company: to the traveller;
  - a booked tour (paid): to the traveller, and to the winning real company's owners and staff.
  - The traveller is written to only at the address they signed in with, checked by a code; a typed guest email is
    never written to (ADR 0027).
- A test tour company `Caspian Trails (sample)` opens with the logins in `PARTNER_DEMO_TOUR_EMAIL`, like the hotel and
  ticket test companies.

## Not yet

- The tour screens inside the partner panel: the approved panel design has transfer, hotel and ticket screens only, so
  tour companies use these calls (or an agent) until a tour screen is designed and approved.
- Small groups stay with Ride2Room (no company is named on a group seat); the check that a group has 4 people.
- Sending requests only to companies that run that tour, in that language; a daily digest or a per-company email
  switch instead of one email per request, and a daily cap per traveller on these notices, before many companies join.
- If companies can ever rename themselves, their name goes through the same contact strip before it goes into an email.
- Every team member, a driver or guide included, can read the request list and paid tours (minimum data); the partner
  terms must say so.
