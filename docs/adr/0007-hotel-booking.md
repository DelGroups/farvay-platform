# ADR 0007: Hotel booking, first version

Status: accepted, 2026-12-25

## Context

The hotel pages are approved, with Booking.com-like rules (Del, 2026-12-25): hotels do not keep rooms for Farvay;
a hotel with live availability confirms at once, the others answer within 30 minutes while the amount is only held;
pay at the hotel only where the hotel offers it, on rooms with free cancellation, the card only checked;
"ask for a better price" sends the same stay to some hotels and a lower price is held for 24 hours.

## Decision

- Catalogue: the approved sample hotels, rooms and prices in `lib/hotels.ts` (generated from the design's data), the same numbers on the page, the markdown twin and the API. It moves to the database, behind the same functions, when real hotels join.
- Tables: `hotel_booking`, `hotel_payment`, `price_request`, `price_offer`. Every change is written to the append-only `event` table.
- One payment per booking attempt, of one kind: `charge` (confirmed at once, or a lower price), `hold` (taken when the hotel says yes, voided when it says no or does not answer in 30 minutes), `card_check` (pay at the hotel, nothing taken).
- A hotel's "no" ends the booking as `declined` and the answer lists up to 3 similar hotels that confirm at once.
- Cancel: all money back until the free day; after it, a flexible rate keeps the first night (pay at the hotel: the first night is charged to the checked card), a no-refund rate keeps all.
- Times (time to pay, hotel answer, how long a lower price is held) are settings in the database. Commission and the no-room voucher are business rules and are not in this code.
- Until hotels have their own panel, the sandbox payment page also carries the hotel's answer ("The hotel says yes" / "The hotel has no room"), as the approved design does.

## Not yet

Rooms re-checked the day before arrival, the no-room-on-arrival guarantee (rehousing, refund and voucher), card re-check before the free day, the hotel panel, and real availability. These come with the hotel panel and the payment provider.
