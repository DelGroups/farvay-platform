# ADR 0005: First booking backend inside the Next.js app

- Status: accepted (2026-12-25). Changes part of ADR 0001 for now; see "Revisit".

## Context

Del approved the site and asked to build the system behind it, transfers first. The site runs on Vercel's free plan (ADR 0003). ADR 0001 planned a separate NestJS service with Redis and WebSockets. A separate always-on service does not fit Vercel, and the first version needs request, offers, hold, payment and cancel, not live sockets yet.

## Decision

- The API lives in the Next.js app as route handlers under `/api/v1`, and is the same API for the site, the apps and AI agents (agent-friendly SOP §3). Domain code is in `apps/web/server/` and does not depend on Next.js, so it can move into NestJS unchanged.
- **Database:** PostgreSQL through Drizzle ORM (the ADR 0001 choice between Prisma and Drizzle). Migrations in `apps/web/server/db/migrations`. Plain Postgres only: Neon's free plan for the test deployment now, our own server later. Local development and tests use PGlite, an in-memory Postgres, with sample companies.
- **Sign-in:** Better Auth with email codes (no passwords). The same code makes a guest account, so a traveller can book without signing up first. The `bearer` plugin lets agents and apps send the session as a bearer token. Test deployments without an email service accept the sample code 123456 (`SANDBOX_CODES=1`); never at launch.
- **History:** every request, offer, booking and payment change writes a row to the append-only `event` table. Status columns are only a quick view of that history.
- **Access:** every query filters by the signed-in customer. Someone else's request, offer or booking answers 404, the same as one that does not exist. Tests prove it for every endpoint.
- **Writes:** every POST needs an `Idempotency-Key`; the same key returns the first answer.
- **Payments:** the `payments` module (ADR 0002) with a sandbox gateway and its own test page at `/pay/sandbox/<id>`. `PAYMENTS_SANDBOX=0` turns it off.
- **Business numbers** (commission, penalties, voucher share) live in the `setting` table, set by Del, never in this public code.
- **Offers** come from the four sample companies of the approved design until real providers join (setting `transfer.sample_bidders`).

## Revisit

When we move to our own server, or when live offers, driver location and chat need always-on processes, move `server/` behind NestJS with Redis and WebSockets as ADR 0001 says.
