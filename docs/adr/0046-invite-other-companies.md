# ADR 0046: Companies invite other companies

Status: accepted, 2027-01-01. Part of the approved partner panel (v3, "Invite a company" in settings).

## Decision

- **Each company has an invite link** `https://ride2room.com/partner?by=CODE`. The code (letters of the name and two digits, e.g. CASPIANL47) is made the first time an owner opens the invite page and never changes (`provider.refer_code`, unique).
- **The join form keeps the code** for the visit (`?by=` is saved in the browser session) and sends it with the application (`referCode`). When the team lets the company in, it is remembered as invited by the code's company (`provider.referred_by`, event `referral.linked`). An unknown code, a company's own code, or a sample company's code on a real team links nobody.
- **The reward (Del, 2027-01-01):** fixed, once per invited company, after a set number of its bookings are finished: a set share of the value of those first bookings. The number and the share are business terms kept only in the database settings `refer.rides` and `refer.percent` (per country later), never in this repository. Without them the invite page says "Reward terms coming soon" and counts nothing. Finished = a ride the driver marked done and still completed; each traveller counts once, so a company cannot reach the reward with one person's rides. The inviter sees the count and its own reward, never the invited company's takings. (Anyone who knows the share could work those takings out from the reward; that comes with any percent reward and is accepted.)
- **Nothing is paid here.** Payouts start with real payments; until then the page says "paid once payouts start". Proposed and not confirmed by Del: only with papers checked and no open complaint.
- **No inviting yourself.** At approval the link is dropped (the company still gets in, event `referral.refused`) when the applicant's email, or its work-mail domain, belongs to a member of the inviting company. The team's Let-in card shows "Invited by <company>". Before any real reward is paid: a different owner email and bank details, and the rides by different verified travellers.
- **Codes reveal nothing.** Codes are short and guessable, so the join page never shows which company a code belongs to.
- **API:** `GET /api/v1/partner/refer` (owners only; 403 for other roles, 401 without a company sign-in): `{code, link, rule {rides, percent} or null, list: [[company, kind, rides done (up to `refer.rides`), your reward AZN, done|set|wait, words]], earned}`. The panel reads it as `PANEL_LIVE.refer`.

## Not yet

- Tour and hotel bookings do not count toward the five yet (rides only).
- The reward as a real payout line in the money page, once payments are real.
