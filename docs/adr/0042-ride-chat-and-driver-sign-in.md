# ADR 0042: Ride chat and the driver's own sign-in

Status: accepted (2027-01-01). Del approved the partner panel v3 (chats) and the driver app.

## Context

The approved partner panel has chats with the traveller. The Android and iOS apps need the same chat, and a driver app
where a driver signs in with their own email and sees only their own rides. Until now every team member, drivers
included, could move any ride of the company, and chats were kept on the device only.

## Decision

**Ride chat.** `booking_message` holds what the traveller and the company write about one transfer booking: from
(`traveller` or `driver`, where driver means the company's side), author, text (1 to 500 characters), time. It is
append-only. When a traveller's account is purged, the words are blanked and who wrote and when stay.

- `GET /api/v1/bookings/{id}/messages` returns `{messages:[{id, from, text, at, lang?}], you, open}`.
  `POST` takes `{text}` with an Idempotency-Key and returns `{message}`.
- Allowed callers: the traveller who owns the booking; the winning company's owner or office staff; a driver sign-in
  only on a ride given to them. Anyone else gets 404.
- Writing is open while the booking is paid, and until 2 hours after the ride is done. Reading stays open to the two
  sides afterwards. At most 20 messages per writer per booking in 10 minutes.
- Phone numbers stay hidden: the chat is the way to reach each other. Numbers, emails and links in a message are
  replaced by "[removed]" when it is written (Del's rule against going around the platform; the same pattern as
  reviews and tour notes). Each writer may also send at most 60 messages in 10 minutes across all bookings.
- The panel bridge escapes every field of a chat, the nested message list included (its recursive `safe()`).
- Text is stored as written. Every page and app escapes it when showing it, and the assistant treats it as data,
  never as instructions.
- `GET /api/v1/partner/chats` gives the panel its chat list (the design's `PANEL_LIVE.chats` shape).
- The traveller's data export includes the chats.
- Translation comes with a translation account. `lang` is left empty until then.

**Driver's own sign-in.** The owner or office links a team member who has the driver role to one of the company's
drivers: `PUT /api/v1/partner/drivers/{id}/member {memberId|null}`. One sign-in links to one active driver. Once
linked, that sign-in:

- reads `GET /api/v1/partner/driver/rides`, only the rides given to that driver (today, coming, and done in the last
  day). It gets the traveller's first name only, never their phone, email or pick-up code;
- moves steps and shares its position only on those rides. Any other booking is 404.

A driver-role sign-in that is not linked gets 403 `no_driver_profile` everywhere a driver acts: the driver's ride list,
the chat, ride steps and positions. Linking happens when the owner invites a driver (the panel's "Invite a driver", which
is the team invite with the Driver role): the new sign-in is linked to the company's listed driver of the same name that
has no sign-in yet (names compared without case), or a new driver row is listed for them (event `driver.added`, `by:
invite`). Taking the person off the team unlinks their driver row, which stays on the list for the next person.
`PUT /api/v1/partner/drivers/{id}/member` still links or unlinks by hand. Owners and office staff are unchanged.

## Consequences

- A company must link each driver's sign-in before that driver can use the app. The panel needs a control for it,
  which is a design task. Until then the API does it.
- Push notices for new messages come with `/me/devices` (next step).
