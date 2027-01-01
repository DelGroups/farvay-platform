# ADR 0051: The team's Today page from real data

Status: accepted, 2027-01-01. Investor walk-through: the admin panel's first page still showed the design's samples.

## Decision

- **`GET /api/v1/admin/today`** (any team role) gives Today from the bookings, payments and cases themselves, in Baku days: bookings today (rides paid, hotel stays confirmed, ticket orders paid, tours paid), bookings each of the last 14 days, rides under way now (driver on the way, waiting or with the traveller on board), open cases, requests Chista read today and cases opened today.
- **Needs a person:** urgent open support cases, and open ride requests with no offer whose pickup is within six hours. Shown to owners and support, whose work they are.
- **Money** (paid online today, and what went back of it, each summed on its own) only for owners and the money team; `money` is null for the others. "Needs a person" is also filtered on the server: other roles get an empty list. A case shows its reason from the page's list only, never words a traveller typed. No traveller's name, email or phone is in the answer.
- The made-up travellers of the demo activity (ADR 0039) are left out, as in reports.
- The approved page is drawn with its own parts (headings, tiles, bars); the design's "Farvay keeps" and "Visits that book" tiles are left out until the share rules and web analytics exist. The live map, payouts, shares and settings pages still show samples and say so.
