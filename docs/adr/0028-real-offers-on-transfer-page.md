# ADR 0028: The transfer page shows the offers companies really sent

Status: accepted (2026-12-31)

## Context

After a traveller sends a request, the approved transfer page drew its offers from its own sample list of four
companies. The server already sends the request to every matching company (ADR 0006): the sample companies answer
with the page's own prices, real companies answer from the partner panel or with automatic prices (ADR 0012). A real
company's offer never showed on the page, and the page could show a sample offer the server did not have.

## Decision

- Once a request is sent (`/live/transfers.js`), the list, the offer page and the comparison read
  `GET /api/v1/transfers/requests/{id}/offers`: every 2 seconds while companies are still answering, then every
  30 seconds. Only active offers show.
- A sample company keeps the design's pictures and words, at the price it sent.
- A company the page has no sample words for (a real company, or the test partner) shows its name, its car model, its
  price and its real rating or "New on Ride2Room", and its real public reviews (ADR 0025). The page claims no rides,
  on-time share, driver name or card terminal for it, and its offer card has no sample photo strip. The offer page
  keeps the design's "Sample photos" note until car photos (ADR 0019) are shown to travellers.
- "Chista would take this one" goes to the best rated offer, then the cheaper one; with no rating yet, the lowest
  price. Its reason names no on-time numbers.
- The page's addresses take letters, digits and `_` only (`#offer-caspian`), so a company id with a dash is shown as
  an alias (`demo-partner` -> `#offer-demo_partner`).
- Until the first offer comes, the list says "Asking drivers in Baku" and shows none; it never fills the wait with the
  design's sample offers.

## Not yet

- Ride now, codes and pay on site still follow the design's sample behaviour, and the page says so.
- Real car photos on the offer page, driver languages, and a company's ride count.

## Company text

Some of the design's templates put an offer's company name and car model into the page without escaping them (they
were written for the fixed sample list). A company's name and car model therefore lose `& < > " ' \`` before they reach
the templates (`&` becomes "and"); review texts are escaped where they are shown.
