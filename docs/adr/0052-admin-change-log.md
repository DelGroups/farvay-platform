# ADR 0052: The team's change log from the events

Status: accepted, 2027-01-01. Investor walk-through: the admin change log still showed the design's samples.

## Decision

- **`GET /api/v1/admin/changes`** (owners only) lists the newest 100 steps the team took, from the append-only events: the events whose actor is a team member (`staff:<member>`, or the member's own user id for team and sign-in steps).
- Only event types with plain words are shown, so a member's own travel never appears; a test team sees only its own members' steps.
- Each row has the action in plain words, the team member's name from their email, the kind of thing and its short id, and the time. The event's details (notes, emails, amounts, old and new rules) are never shown here.
- Nothing can be changed or deleted from it, as with every event.
