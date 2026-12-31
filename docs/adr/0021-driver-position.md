# ADR 0021: The driver's position for the traveller

Status: accepted, 2026-12-31. Del chose Google Maps Platform (2026-12-25); its key and billing are not set up yet, so this works without it.

## Decision

- **Only between "on the way" and pickup.** The driver's page asks the phone for its position once the driver taps "on my way" and sends the newest reading every few seconds (at most one kept every 4 seconds). Before that, after pickup, or for a cancelled ride, the server refuses or deletes it.
- **No trail.** One row per ride, replaced by each reading (rounded to about 1 m) and deleted at pickup, at the end of the ride or on cancel. Where a driver went is never kept.
- **The traveller sees** how far the driver is in a straight line to a known pickup place, and when the phone last said so; nothing older than 3 minutes is shown. Only the traveller of that booking sees it; another company gets 404.
- If the driver's phone does not share its position, the page says so and the traveller only sees the steps.
- Every other way a ride ends deletes it too: a cancelled hotel stay takes its ride's position with it, the trip page shows nothing unless the booking is paid, and the daily clean-up job deletes any reading over an hour old (no-shows, rides left at "arrived", support cancels).
- **Who can send it, for now:** any member of the company that has the ride, because a sign-in is not yet tied to one driver. When drivers get their own sign-in, only the driver given the ride may send it.
- **Privacy:** the driver's position is the driver's personal data. The partner terms and the privacy notice must say it is shared with the traveller only between "on the way" and pickup, and not kept.
- Today's points for known places (airport, city centre, resorts) are rough public map positions in `lib/transfers.ts`.

## With the Google Maps key

- Road distance, traffic and an arrival time, from Google's routes.
- Address search for any pickup, so every pickup has a point.
- A live map on the trip page: Google's terms limit showing its routes on other maps, so check the terms before choosing a map for the trip page.
- Driver guidance stays a button that opens Google Maps or Waze on the driver's phone.
