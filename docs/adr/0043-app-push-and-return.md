# ADR 0043: App phones, push notices, and the way back from payment

Status: accepted (2027-01-01). This is for the Android and iOS apps Del approved.

## Decision

**Phones.** `user_device` keeps one row per phone with the app: its Expo push token and platform.
- `POST /api/v1/me/devices {token, platform}` adds the phone. If another person had signed in on that phone, it moves to the new person.
- `GET /api/v1/me/devices` lists your phones. `DELETE /api/v1/me/devices/{id}` is for sign-out on that phone.
- There is no user id in the address, so a person only ever touches their own phones. Another person's phone is 404.
- Each person may have at most 10 phones. The phone seen longest ago goes first.
- Deleting an account stops its notices. Purging an account deletes its rows, because push tokens are personal data.

**Notices.** They go where service-day texts go: driver given, on the way, and here, with the same words as the text. Chat sends one too, to the other side: the traveller, or the driver linked to the ride (ADR 0042).
- A chat notice says who wrote, never what they wrote. No notice carries a price or the pick-up code.
- Sending is a stand-in until `PUSH_PROVIDER=expo` is set. `EXPO_ACCESS_TOKEN` is optional.
- Expo's push service gets the token, the title and the text. When Expo reports `DeviceNotRegistered`, the phone is forgotten.
- A notice never stops the step that caused it.

**Back to the app after paying.** `POST /api/v1/bookings/{id}/payment?returnTo=ride2room://...` adds `returnTo` to `continueUrl`. An app may also add it to the group payment page's address.
- After the person pays or fails on the payment page, the page sends them to `returnTo` with `?payment=<id>&status=paid|failed`.
- Only the apps' own schemes (`ride2room://`, `ride2room-driver://`) or a path on this site are accepted. Anything else is ignored, so the page can't send people to another site.
- The app must still read the booking from the API to know it is paid. The `status` in the address is only a hint.

## Consequences

- The privacy notice should say that the apps' phones get push notices through Expo.
- The real payment gateway must pass `returnTo` on as its success and failure address, with the same allow-list.
