# 0009. Partner and admin access, and Farvay's rules kept out of the code

Date: 2026-12-25 · Status: accepted

## Context

The approved partner and admin panels show Farvay's share, levels, penalties and dispute wording. This repository is
public, so those values and that wording must not be in it. Access must be checked on the server, and the sample sign-in
code 123456 (accepted on test deployments) must never open a real company's panel or the admin panel.

## Decision

- **Partners**: `partner_member` lists the verified emails that may act for a company (owner, staff, driver), so an owner
  can add a driver before they first sign in. Every `/api/v1/partner/*` call resolves the company from the signed-in
  person on the server and answers only with that company's requests, offers and bookings. Drivers cannot send prices.
- A company sees what it needs to price a ride, never who the traveller is; name and phone appear once a booking is paid.
- On a server that accepts sample codes, only companies marked `sample` open (`panel_closed_here` otherwise).
- **Admin**: `staff_role` is granted in the database only, never through the API. (The admin API and its sign-in follow.) *Superseded by ADR 0010: `staff_member` with invitations, device check and roles.*
- **Rules**: the panels read every Farvay number and internal rule sentence from `window.FARVAY_RULES`. The server fills it
  from setting rows whose key starts with `rules.`, only for a signed-in partner or admin (`GET /api/v1/partner/me`).
  No values are in this repository: not in code, seed files or tests. The design preview loads its samples from
  `rules.sample.js`, which the import removes and never copies.
- `POST /api/v1/partner-applications` takes "Partner with us" requests without sign-in.

## Consequences

- Del (or the admin panel later) adds the `rules.*` rows and the first `partner_member` rows; the first owner comes from
  `FIRST_OWNER_EMAIL` (ADR 0010).
- Previews share the live database for now (one `DATABASE_URL` for production and preview), so a preview never runs
  migrations or seeds; it does only when `MIGRATE_ON_START=1` is set for a preview that has a database of its own.
- Panels stay out of search, the sitemap and llms.txt.

## Automatic prices and luggage (2026-12-28): working default chosen by the coordinator, Del to confirm
Del has not answered this question directly; the coordinator chose this default so the work can go on. An automatic price goes out only when the request's luggage is within the published limit of the car the company would send, and the company confirms the luggage after booking. Any other request waits for a person at the company. (Working default chosen by the coordinator; Del to confirm or change.) Built and enforced in code: ADR 0012. One setting (`transfer.auto_price`) switches it: until Del confirms, only sample companies send automatic prices.

## Letting a company in (2026-12-28)
An owner approves a partner application with a fresh device check: the company becomes a provider and the applicant's email becomes its owner in the partner panel. Applications made while a test team decides only ever become sample companies. Saying no needs a reason, which is kept in the history and emailed to the applicant only if the applicant confirmed the email.

Nobody can apply in someone else's name: an application can only be approved after the applicant shows the email is theirs by signing in with a code sent to it (applying while signed in with that email, or POST /api/v1/partner-applications/{id}/confirm-email later). This uses the same email-code sign-in as everything else, so there is no separate link or token. On a test site that accepts the sample code, such a check counts only for a test team. So when sample codes are switched off before launch, anyone who applied while they were on must confirm again (launch step). The "Partner with us" form on /account sends the application; if the person is not signed in with that email, the next time they sign in with it on /account, on any device, the page asks "Did you apply to work with Farvay?" for each waiting application (GET /api/v1/partner-applications/mine), with the company name shown as text. Signing in proves the email, not who applied, so only "Yes, it was me" confirms it (confirm-email); "Not me" closes it for good (status withdrawn, POST /{id}/not-mine). A sample-code check is asked again once real codes are on. Signing in with Google counts as proof of the email too, since Google checks the address. An email that already belongs to a partner company cannot own a second one (409).

## Cars and drivers (2026-12-29)
A transfer company keeps its cars and drivers on the server (tables `partner_car`, `partner_driver`; `GET/POST /api/v1/partner/cars`, `DELETE /api/v1/partner/cars/{id}`, `POST /api/v1/partner/drivers`, `DELETE /api/v1/partner/drivers/{id}`). Only the owner or office staff change them; a driver login and every other company are refused, and another company's car answers 404. A car must be new enough for its level (Economy 2018+, Comfort 2021+, Premium 2024+); its seats come from the published class limit. A new car starts as `checking` and gets no requests until its photos and papers are checked; the check itself (with photo storage) comes later. Removing is a status change, never a delete, and every change is an event. For a driver only a display name and a short line are kept, no phone number.

## Ride day (2026-12-29)
Once a transfer booking is paid, the company's owner or office staff give it to one of its active drivers and a ready car (`POST /api/v1/partner/bookings/{id}/ride`, table `ride`). The car must be the type the traveller asked for, the same level or better, new enough for the level asked for, with enough seats; an automatic price needs its luggage confirmed first. The driver and car can be changed until the driver sets off. Then anyone on the company, a driver's login too, moves the ride one step at a time (`POST /api/v1/partner/bookings/{id}/ride/step`): on the way, at the door, on board, done. "On board" needs the 4-digit code that only the traveller sees (`GET /api/v1/bookings/{id}` → `ride.pin`, until they are on board), so the right person gets into the right car; after 5 wrong codes the ride takes no more codes and support takes over. "Done" completes the booking. Every step is an event on the booking. The traveller sees the driver's first name, the car and the plate; no driver phone is kept, so calls and messages go through Farvay support until masked calling exists. The driver's position on the map needs the maps key (Del).

## The company's team (2026-12-29)
An owner keeps the company's team in the panel (`GET/POST /api/v1/partner/team`, `DELETE /api/v1/partner/team/{id}`): a person is invited by work email with a name and a role (driver, dispatcher = `staff`, or owner) and signs in at /partner with a code sent to that email, the same as everyone else. Only an owner invites or removes; dispatchers can see the team; drivers see no one else's email. An email works for one company only, and an email held elsewhere gets the same refusal whatever company holds it, so the panel never tells which company holds it (it does show that the email is taken somewhere, which is accepted). The database enforces it too: a unique index on the email among people still on a team. Removing sets `removed_at` (the row stays for the history) and the person no longer gets in from their next request; nobody removes themselves, and a company keeps at least one owner. Invites and removals are events. On the live site, where sample codes are off, a sample company's team cannot be changed (its demo login must not invite anyone). Demo logins (`PARTNER_DEMO_EMAIL`) use reserved addresses nobody can register (`.example`, `.test`, `.invalid`); a login taken out of that setting is taken off the sample team at the next start, with a `member.removed` event. No email is sent with the invitation yet (the owner tells the person); a "you were added" email can follow once Farvay has its own mail domain.

## Reviews after a ride

Only the traveller who took the ride writes a review (`POST /api/v1/bookings/{id}/review`), once, and only after the ride is done (the booking is `completed`). It has 1 to 5 stars, chips from a fixed list, whether the car looked like its photos, and up to 500 characters. Another person's booking is a 404, as everywhere. The tip and photos on the design's review page are not shown on a real ride: the tip waits for real payments, the photos for photo storage.

The company reads its own reviews in the panel (`GET /api/v1/partner/reviews`, every role on the team) with the traveller's first name and initial only, never their phone or email, plus its average, its finished rides, offers booked out of offers sent and its median answer time. The owner or office staff may answer each review once (`POST /api/v1/partner/reviews/{bookingId}/answer`). Writing and answering are events. Reviews are in the traveller's data export; when an account is purged the words of its reviews are wiped and the stars stay. Reviews are not shown to other travellers yet, and the companies' shown rating does not follow them yet.

## The company's money page

Only an owner sees it (`GET /api/v1/partner/money`); dispatchers and drivers get 403, as the team roles say ("Owner: sees everything, money too"). It counts the company's own transfer rides only: paid rides not driven yet, rides done and not paid out, and payouts. Payouts start only once real card payments are on (Del chooses the gateway), so that list is empty until then and the page says so; the design's pay-on-site balance waits for the same reason. The company's part is the price minus Ride2Room's share, a rule kept only in the database (`rules.share.car`); without it the page shows full prices and says the part will follow. The eight-week chart counts rides done each week, by the time of the driver's "done" event (or the booking's own time when a ride was closed without it). Before real payouts: keep the share on each booking when it is made, so a later change or a launch discount does not rewrite past rides; and pay-on-site rides need their own sums, since the driver already holds part of the price.
