# ADR 0020: Service-day text messages

Status: accepted, 2026-12-31. Del 2026-12-24: "SMS and push on the day of the service". No SMS company is chosen yet, so this works on a stand-in.

## Decision

- **Only about a trip the traveller booked**, sent to the phone they gave for it. Never advertising. Today: the first time the ride gets a driver (driver's first name, car, plate, pickup time), when the driver is on the way, and when the driver is at the door.
- **No code and no price in a text.** The 4-digit code stays on the trip page; a text can be read by anyone holding the phone.
- **Once per booking and kind** (unique index): a repeated step or a change of driver never sends again; the trip page shows the change.
- **Sent after the change is saved.** A failed text is recorded (event `booking.text_failed`) and never undoes the ride step.
- **The number is not copied.** It is read from the booking when sending; only its last two digits stay with the message. Local Azerbaijani numbers (050 ...) get +994; other numbers must give their country code, or no text is sent.
- **The traveller's data**: the export lists the texts made for their bookings; deleting the account blanks their words.
- **Stand-in**: with no `SMS_PROVIDER` set, the message is kept with status `stand_in` and nothing leaves the server. A real company is one adapter (`send(to, text)`) plus its key in the hosting settings.

- **Words typed by companies** (driver name, car, plate) pass only as plain words: links, phone numbers and emails are dropped, so nobody can send a link under Ride2Room's name. A provider's error is recorded with its digits masked.

## Before a real SMS company is switched on

- Retry a failed text once within 15 minutes, or let support resend it.
- Send after the answer (Next `after()` or a queue), so a slow SMS company never slows the driver's tap.
- Quiet hours (Baku time) for "driver given" only; on the way and at the door go at any hour.
- Allow only the countries the SMS account is set up for.

## Not yet

- The day-before reminder (needs a scheduled job), hotel and ticket day texts, and a text when the driver is late.
- Web Push for signed-in travellers (needs our own push keys, no paid account).
- Partner sign-in by phone (the partner panel's `BY='phone'`) once the SMS company exists.
