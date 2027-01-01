# 0038. Company panel settings: notifications and work area

Date: 2027-01-01
Status: accepted

## Context

The approved company panel (v3) has two settings screens that only lived in the browser: what each person gets a
message for, and where the company works. A setting kept on one device is lost on the next, and the work area must
change which requests a company sees.

## Decision

- Table `partner_pref (provider_id, user_id, kind, data, updated_at)`. `kind = notify` has one row per person
  (`user_id` set); `kind = area` has one row per company (`user_id = ''`). Each save also writes a
  `partner_pref.saved` event, so the row is only the current copy.
- `GET/PUT /api/v1/partner/notify-settings`: any member, only their own choices. A booking to confirm and a problem on a
  ride always reach them and are not switches.
- `GET/PUT /api/v1/partner/work-area`: owner and office staff of a car or tour company.
- The work area filters now by what the server can tell without a map: airport trips need "Baku airport", trips to or
  from outside Absheron need "Trips out of town". Requests the company already priced stay visible. No automatic price
  goes out outside the area.
- The start place and distance are kept for the map. They narrow requests once addresses have map positions (Google
  Maps key).

## Consequences

- "By email" off stops the new-request emails (today: private tour requests). Emails that always reach a company (a
  booking to confirm, a problem on a ride) ignore it. The other switches (phone, automatic offers, messages, payments,
  day before) are kept and take effect when those messages exist (push, reminders).
- A place the server cannot place in an area (a typed address) counts as inside: "Baku airport" off covers only the
  listed airport place, not a typed address that happens to be at the airport, until addresses have map positions.
- The start place is the company's own text: escape it wherever shown, never show it to travellers or send it to a map
  service without treating it as the company's data.
