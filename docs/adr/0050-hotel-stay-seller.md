# ADR 0050: The company that sold a hotel stay is saved on it

Status: accepted, 2027-01-01. A reviewer follow-up before a real hotel joins.

## Decision

- **Each hotel booking keeps its seller** (`hotel_booking.provider_id`): the hotel's own company when it had joined Ride2Room at booking time (`provider.listing`), otherwise null.
- **Only the seller sees and answers the stay** in its panel, and only it answers the stay's review. A company that takes the same hotel later never sees an earlier guest; a stay with no seller stays with Ride2Room's support. Admin reports count a stay for its seller, and My trips offers a review only for a stay with a seller. One company per hotel is already enforced (`provider.listing` is unique).
- **Existing stays** get the company that had the hotel when they were booked (migration 0050); earlier ones keep no seller. This is the same rule the panel used before ("booked since the company joined"), now saved rather than worked out each time. The backfill only knows who holds each hotel today: if a hotel had already changed hands, the old company's stays get no seller and go to support, the safe side. No hotel has changed hands yet.

## Why

A hotel can change hands. Working the seller out from today's owner of the listing would hand a new company the names and reviews of guests it never served, and would move report numbers between companies.
