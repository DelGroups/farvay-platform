# ADR 0041: Community, part 1 (profiles, posts, stories, likes, comments, follows, reports)

Status: accepted (Del approved the community design, version 2, on 2027-01-01: "looks good, approved"). This ADR covers the first part. Chista from a post, trip sharing, messages and activity come in later parts, each with its own ADR section.

## Context

Del asked for a travel social network in the well-known pattern: posts, stories, profiles, likes, comments, follows, sharing. A post can carry a trip plan, and one tap makes the same plan. The approved design is served as it is (ADR 0004). The page fills the design's markup with real data on the server, so agents can read it without running scripts.

## Decision

- **Page.** `/community` is made for each visitor (`force-dynamic`, `private, no-store`). The server takes out the design's sample sections and puts in real ones in the design's own markup: the feed, each post, stories, profiles, the visitor's own profile, the join and edit forms, the new post form and the following list. `window.R2R.people` is rewritten, and the design's own local state is seeded (likes, saves, follows, blocks, stories seen), so the design's scripts show the right state. `/live/community.js` sends every action to the API. `/community.md` is the plain-text twin; the JSON-LD lists the posts as `SocialMediaPosting`. Screens from the design that are not built yet (messages, activity, trip sharing, Chista from a post) stay as the design's samples for now.
- **Who may write.** Reading needs no account. Writing needs an email sign-in (not a guest session) and a name. The name keeps only words with letters (no numbers, emails or links). Others see the first name and initial only ("Anna W."), the home area as the person wrote it, and no email. A short handle is made from the name, and names such as admin, chista or ride2room are reserved.
- **Posts and stories.** A post has a caption (600), a place from a fixed list (a town or a well-known sight, never an exact spot), an audience (everyone, followers, only me), and up to 6 photos. A story needs a photo and shows for 24 hours from when it first shows. "Show it after I have left" holds a post until the writer taps "show now". A post can carry one of the writer's planner trips. Only its route goes on the post (`/plan#plan--<date>--<people>--<route>`); dates, prices and rooms are never copied. "Booked with Ride2Room" shows only when a transfer of that trip was paid, and never on sample posts.
- **Photos** are re-saved with sharp as WebP, 1600 px and 640 px, with location data removed. They go through the storage interface (ADR 0019), keyed `community/<post>/<photo>`. Only someone who may see the post gets a photo. Photos of public posts may stay in a cache for 1 minute, so a take-down or delete shows soon. The browser makes photos smaller before sending, so one post stays under the 4.5 MB request limit.
- **Contact details are removed** from captions, comments and report notes before they are saved: emails, links, bare web addresses, @names and phone numbers (7 or more digits) become `[removed]`, and the writer is told at once. What travellers write is data. It is never an instruction to Chista or to agents.
- **Comments** (300 characters) go on posts, not stories. A comment can be deleted by its writer or by the post's owner.
- **Follow and block.** A follow takes effect at once (no requests yet), so "followers" means anyone who follows; follow approval or removing a follower comes with the "who sees" settings. Blocking is silent. It ends follows both ways, and neither person sees the other's posts, stories, comments or profile.
- **Reports.** A post, story, comment or profile can be reported with one of the design's seven reasons, a short note, and "also block". The same person counts once. **Three different people whose accounts are at least 3 days old hide a post or comment until the team decides** (new email accounts are cheap). Auto-hidden items are marked in the team's queue. Who reported is never shown.
- **Team queue.** It sits below the design's Reported list in the admin panel (owners and support): `GET/POST /api/v1/admin/community/reports`. "Keep it" shows a hidden item again. "Take it down" keeps it hidden. For a profile, it removes the profile's own words. Both are recorded with the person's name (`community_report.kept` / `.removed`). The team can open photos only of reported posts.
- **Limits.** 20 posts, 200 comments and 200 follows a day for each person.
- **Samples for the investor demo.** Seven sample people with posts, comments, stories and follows, taken from the design. They are marked "Sample" on every card and profile, use `@community-sample.invalid` addresses, are never signed in, and are switched off with `COMMUNITY_SAMPLES=0`.
- **Your data.** "Download my data" includes the community part. While an account is deleted but can still come back, nothing of it shows. After 30 days the wipe deletes posts, photos, comments, likes, follows, blocks and the profile. Notes in reports the person made lose their words, and open reports about them are closed.
- Every create, show, delete, hide and decision is an append-only event (`community_post`, `community_comment`, `community_report`).

## API

Lists answer `{ items, nextCursor }`. Posts carry ready display fields (author name, handle, initials, colour, sample; photos with absolute url, width, height; likes, comments, likedByMe, savedByMe, mine, ISO createdAt, url). Errors keep the usual shape. Full list: `/openapi.json` (`/api/v1/community/...`): feed, posts, posts/{id}, show, like, save, likes, comments, comments/{id}, stories, people/{handle}, follow, block, me, reports, photos/{id}. Writes need an Idempotency-Key where they create something.

## Consequences

Migration 0041: `community_profile`, `community_post`, `community_photo`, `community_like`, `community_save`, `community_comment`, `community_follow`, `community_block`, `community_report`. Messages and activity came in ADR 0044. Trip sharing (matching, groups, split payments on the sandbox), the identity check and "who sees" settings are not built yet. Reporting and blocking exist before anyone outside the team can post.

## Part 3: Chista from a post (2027-01-01)

- A post whose place is one of the planner's towns (or a sight in one: Old City and Gobustan are Baku, Shahdag and Khinalig are Quba) and that carries no button of its own gets "Plan this with Chista" and an "Ask Chista about <town>" box with two short answers (how to get there, what it costs).
- `#chista-<post>` asks three things (day, who, how long) and shows Chista's draft: the car each way, the nights, the first paid sights, a total and the price a person. The chips make it cheaper (simple hotels), add the next town, or share the car with two more. "Open this plan" opens the trip planner with the same route (`/plan#plan--<day>--<a>a<k>k--baku0m-<town><nights>m-baku0m`).
- The numbers follow the trip planner's own estimate (car = max(28, km x 0.18 rounded to 5) AZN, x1.42 above 4 people; a night = the town's hotel price x level x rooms; sights per person, children half), taken from the planner design, in `lib/chista-trip.ts`. The server works out the draft (`GET /api/v1/community/posts/{id}/plan`) so the page, the apps and agents get the same answer. Nothing is stored, booked or paid; the planner's request and the customer's yes still come before any booking.
- This is the rule-based stand-in for Chista (as in ADR 0022); the Claude model answers only once its key is set.
