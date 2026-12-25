# ADR 0006: Connecting the approved pages to the API

Status: accepted, 2026-12-25

## Context

The approved pages are served as they are (ADR 0004). Their own script simulates every step: sign-in, offers, payment, cancel.
The booking API exists (ADR 0005). The look and behaviour Del approved must not change while the steps become real.

## Decision

Each approved page gets one small script of its own (`apps/web/public/live/<page>.js`), added by the page's route.
It runs after the design's script and adds the real call at the moment the design already has the step:

| Step on the page | Real call |
|---|---|
| Email code (`#f14`) | Better Auth email code sign-in, then `POST /api/v1/transfers/requests` |
| Payment step (`#pay`) | Hold the chosen offer, then start the payment |
| "The payment goes through / fails" | The sandbox gateway settles the payment |
| Cancel | `POST /api/v1/bookings/{id}/cancel` |

The page and an outside agent use the same public API. The design's own screens stay; the server's answer decides (a wrong code or a taken offer is shown with the design's own message and toast).
Steps the API does not have yet (ride now, by the hour, return trip, stops, codes, pay on site, changing the time) keep the design's sample behaviour, and the page says that such a booking is not real yet.

## Consequences

- No approved screen is redrawn, so nothing needs a new approval.
- The script depends on names in the design script (`S`, `ACT`, `go`, `toast`, `bad`, `cur`, `eff`, `CO`, `stage14`). A new design build must keep them; the agent tests fail if it does not.
- When a page later moves to React, its live script is removed.
