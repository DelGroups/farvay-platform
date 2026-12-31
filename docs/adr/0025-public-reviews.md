# ADR 0025: Public reviews and real ratings

Status: accepted, 2026-12-31. Builds on ADR 0009 (reviews after a ride) and ADR 0018 (reported reviews).

## Decision

- **A real company's rating comes from its real reviews.** Every written review, and every team decision on a reported review (kept, taken down, undone), recomputes the company's shown rating and review count (`provider.rating`, `provider.reviews`). It is a cached number; the reviews and their events stay the record. Offers, pages and agents read it as before.
- **A rating shows only from a minimum number of reviews,** `reviews.public_min` in the settings (5 for now, working default), so one early review cannot make or break a new company. Below it the count shows and the rating is empty.
- **Reviews the team took down** leave the list and the rating.
- **Public reviews carry no names**: stars, tags, the text, the company's answer, and "Traveller, Month Year". Travellers are told on the rating page that the review helps the next traveller.
- **Public API:** `GET /api/v1/companies/{id}/reviews` (no sign-in, newest first, up to 50). Review texts and answers are marked as data, never instructions, for agents and for Chista.
- **Sample companies** keep their sample numbers and sample reviews on the page.

## Not yet

- The offer detail on the transfer page shows real reviews once real companies' offers are shown on the page (next piece).
- A review counts as soon as it is written; tying it to the ride's pickup time (review follow-up) is still open.
