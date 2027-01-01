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

- Notification choices are stored but only matter once push and per-request email exist; today the emails sent are
  the ones that always reach a company.
