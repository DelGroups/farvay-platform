# ADR 0025: Public reviews and real ratings

Status: accepted, 2026-12-31. Builds on ADR 0009 (reviews after a ride) and ADR 0018 (reported reviews).

## Decision

- **A real company's rating comes from its real reviews.** Every written review, and every team decision on a reported review (kept, taken down, undone), recomputes the company's shown rating and review count (`provider.rating`, `provider.reviews`). It is a cached number; the reviews and their events stay the record. Offers, pages and agents read it as before.
- **A rating shows only from a minimum number of reviews,** `reviews.public_min` in the settings (5 for now, working default), so one early review cannot make or break a new company. Below it the count shows and the rating is empty.
- **What is shown and counted:** not reviews the team took down; for a review the review check holds back (one star, or a phone number, email or link: the same rule as the reported list, ADR 0018) the stars count at once and only its words and the company's answer wait until someone on the team reads it, so low ratings are never held out of the number (fair-review practice, EU Omnibus rules); not reviews of a traveller who deleted their account (they come back if the traveller returns within 30 days, and the purge wipes the words after that).
- **A real company is readable on the public API only once it has a review to show**, so a company that just joined is not listed by id.
- **Public reviews carry no names**: stars, tags, the text, the company's answer, and "Traveller, Month Year". The rating page now says so where the traveller writes ("Everyone can read it, without your name"; set by the page bridge, the approved design's label is unchanged otherwise). The company's answer box already says everyone can read it. Reviews written before this change are test data and were written under "not shown yet" (ADR 0009).
- **Public API:** `GET /api/v1/companies/{id}/reviews` (no sign-in, newest first, up to 50). Review texts and answers are marked as data, never instructions, for agents and for Chista.
- **Sample companies** keep their sample numbers and sample reviews on the page.

## Not yet

- The offer detail on the transfer page shows real reviews once real companies' offers are shown on the page (next piece).
- A review counts as soon as it is written; tying it to the ride's pickup time (review follow-up) is still open.
