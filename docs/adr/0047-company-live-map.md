# ADR 0047: The company's live map of its drivers at work

Status: accepted, 2027-01-01. Part of the approved partner panel (v3, "Live map": "Where your drivers are now. The place comes from the driver's phone while they are at work").

## Decision

- **Only while at work, only from the driver's own sign-in.** The driver app sends where the phone is (`POST /api/v1/partner/driver/position` `{lat, lng, accuracy}`) while the driver has switched "At work" on, and `DELETE` when they switch it off. Owners and office staff cannot send a place for a driver (403 `drivers_only`). A driver sign-in not linked to a driver name is refused as before (ADR 0042).
- **Only the newest place is kept** (`driver_position`, one row per driver, rounded to about a metre, at most one reading every 4 seconds). It stops showing after 10 minutes without news, and it is deleted when the driver stops, when the company takes the driver off its list, and by the hourly sweep once it is an hour old. No trail, no history.
- **Who sees it:** the owner and office staff of that company only (`GET /api/v1/partner/positions`), each driver with what they are doing now (free, on the way to a pickup, with travellers, from the ride steps) and their next ride. Drivers do not see each other; travellers see only their own driver on the way, as before (ADR 0021); other companies see nothing.
- **Shape** (the panel reads it as `PANEL_LIVE.positions`): `{positions: [{id, lat, lng, state: free|go|ride, text, next, at}]}`. The panel reads it when the map opens and every 30 seconds while it stays open.
- **The map picture** is the panel's own drawn Baku map until the Google Maps key exists (keys-needed.md).

## Not yet

- The "At work" switch is in the driver app (apps thread); the website has no driver screen for it.
- Telling drivers in the privacy notice for companies that their place is shared with their company while at work.
