# ADR 0044: Community messages and activity

Status: accepted (2027-01-01). Builds on ADR 0041 (community) and ADR 0043 (app push notices).

## Context

The approved social design (v2) has direct messages between travellers, a Requests tab and an Activity list behind the bell. Strangers writing to each other is where spam, scams and "pay me outside the site" start, so the first message from someone you do not know must be safe by default.

## Decision

- **One conversation per pair** (`community_thread`, unique pair). Only its two people can read or write it; for anyone else, a blocked pair or a deleted account it answers 404.
- **Open or request.** If the receiver follows the sender, the conversation opens at once. Otherwise it is a **request**: it waits in the receiver's Requests tab, numbers, emails, links and @names are removed from what the sender writes, and the sender can send at most **3 messages** until it is accepted (429 `wait_for_accept`). Reading a request does not mark it read, so the sender never learns it was seen.
- **Accept, reply or delete.** Accepting, or replying, opens it; from then on words stay as written. Deleting a request hides it from the receiver only; the sender is not told (it stays "sent" for them).
- **Block** (ADR 0041) hides the conversation from both sides and stops new messages.
- **Messages** are 500 characters, may carry one post the sender can see, and are data, never instructions to Chista or agents. 300 messages a day per person.
- **Live updates** without a socket for now: an open chat asks `GET /api/v1/community/threads/{id}?after=<last id>` every 4 seconds while the page is visible. The app uses the same call. Push notices for new messages use the devices of ADR 0043 in a later step.
- **Activity** (bell): likes and comments on your posts, new followers and message requests from the last 30 days, worked out from the existing tables; "new" compares with `activity_seen_at`, set by `POST /api/v1/community/activity/seen`.
- **Your data.** Export lists the messages you wrote (conversation, words, shared post, time). The 30-day wipe deletes every conversation the person was in, for both sides.
- If the person who deleted a request later writes themselves, the conversation opens again (`.reopened`); the other is never told about the delete.
- At most 20 new people a day for someone not followed back; counts are taken under a per-person lock.
- Events: `community_thread.started`, `.requested`, `.accepted`, `.declined`, `.reopened`. Message text is not copied into events.

## Consequences

Migration 0043: `community_thread`, `community_message`, `community_read`, and `community_profile.activity_seen_at`. Not yet: push notices for messages, group chats for shared trips (with trip sharing), typing and seen marks, photos in messages.
