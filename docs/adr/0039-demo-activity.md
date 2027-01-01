# 0039. Demo activity for showing the product

Date: 2027-01-01
Status: accepted

## Context

Before real companies join, the company panel of the sample car company is empty, and investors see nothing
working. The coordinator chose (easy to change) a demo mode: believable activity, clearly labelled, kept apart from real
data, and easy to remove before launch.

## Decision

- `DEMO_ACTIVITY=1` turns it on. It fills only the sample company `demo-partner` (Demo Transfers):
  - 20 days of finished rides with drivers, ride steps, money and some reviews;
  - today's and the next two days' rides, some still needing a driver;
  - three open requests.
  Dates move with the clock. A run happens at most every ten minutes per server, when the company panel opens.
- The travellers are made up (`user.demo = true`, migration 0038, emails at `demo.invalid`). They never sign in and
  never get email.
- Kept apart:
  - Their requests reach sample companies only.
  - Admin reports leave them out.
  - Admin lists label them "(demo)".
  - The panel shows a "Demo data" note.
- Rows are written as finished history with their events (`data.demo = true`). Passed rides are finished by adding
  events, as a real ride would be.
- Removing it: unset `DEMO_ACTIVITY` and redeploy. At the next start every demo row (travellers, requests, offers,
  bookings, payments, rides, reviews and their events) is deleted. This is the one exception to append-only history,
  because none of it happened.

## Consequences

- Before launch `DEMO_ACTIVITY` must be unset (on the launch checklist).
- Hotel, ticket and tour panels and the admin dashboard still show the design's own samples; they get labelled in a
  later step.
