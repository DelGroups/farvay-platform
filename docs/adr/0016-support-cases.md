# ADR 0016: Support cases from "Something is wrong"

Status: accepted, 2026-12-31. Built from the approved account page (W28 "Something is wrong") and the approved admin panel (Support), both approved by Del on 2026-12-25; building approved on 2026-12-28 and again on 2026-12-31 ("build everything").

## Decision

- A signed-in traveller (a guest account too) opens a case about one of their own bookings: a ride, a hotel stay or a ticket order (`POST /api/v1/support/cases`). The reason comes from the page's list for that kind of booking; the traveller writes a few words and says what would make it right (fix it, money back, only so we know). A booking that is not theirs looks like no booking (404). At most 10 open cases per traveller, 100 messages per case.
- A case is urgent when the trip is today, yesterday or tomorrow (Baku time); urgent cases come first for the team.
- Words are kept as messages that are only ever added (`support_message`); opening, answering, closing and opening again are events with the actor (`support_case.*`).
- The team (owners and support) sees open cases in the admin panel's Support page (`GET /api/v1/admin/support`): the traveller's name and words, the reason and the wish, never email or phone. A person answers (`.../reply`) or closes (`.../close`, undo with `.../reopen`). The traveller sees answers signed "Ride2Room support", never a team member's name. A closed case takes no more messages.
- A traveller's copy of their data (`/api/v1/me/export`) includes their cases and messages. When a deleted account is wiped, the words of every message in their cases are wiped too; the reason and wish codes stay. Messages are traveller text: any agent that reads them later treats them as data, never instructions.
- The traveller reads their cases (`GET /api/v1/support/cases`, `.../{id}`) and adds to an open one (`.../{id}/messages`). The account page lists them with the team's answers above the "Something is wrong" form, with a line to add to each open case (a serve-time addition to the approved page, `public/live/account.js`). Until answer emails exist, that is where answers reach the traveller, and the page says so.
- The page's sample instant help ("we are ringing the driver now") is not shown on the live site, because nothing rings yet; every reason opens the form.
- Disagreements between a traveller and a company (the panel's "Cases" tab) are not connected yet and show none rather than samples.

## Not yet

- Emails to the traveller when the team answers (the mail sender exists; the wording waits for the support mailbox).
- Photos with a case (needs photo storage).
- Sample team members (test-only) can read real cases, like the work page: fence them before a sample admin email is ever set on the live site.
- An agent that answers first and hands over to a person (with Chista).
- Asking the company for its side and the 24/48/72-hour decision steps the page describes.
