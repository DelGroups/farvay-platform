# 0008. The account page, and what a traveller can see, take and delete

Date: 2026-12-25 · Status: accepted

## Context

The approved account page (sign in, sign up, account, My trips, help, partners, legal; design W30) opens with a sample
traveller already signed in. CLAUDE.md asks that customers can view, export and delete their data, that sign-in uses the
libraries named in the ADRs (Better Auth), and that Google and Apple appear only where they really work.

## Decision

- The page is served as it is at `/account` (ADR 0004); `/sign-in` and `/help` are short addresses for its steps, and
  `/account.md` is the help in plain text. Other pages link to `/account#<step>`.
- `live/account-start.js` runs before the page and removes the sample traveller, so nobody sees a sample person's details.
  `live/account.js` connects the steps (ADR 0006): email code, name and country for a new email, Google and Apple (shown
  only when their keys are set, see `/api/v1/sign-in-ways`), real My trips, sign out, a copy of the data, delete.
- Face or fingerprint sign-in (passkey) is hidden until Del decides on it.
- API: `GET/PATCH/DELETE /api/v1/me`, `GET /api/v1/me/trips`, `GET /api/v1/me/export`. There is no user id in these
  addresses: each answers only for the signed-in person.
- Delete: the account is closed and every device signed out at once. Signing in within 30 days brings it back (the design
  promises this). After 30 days `purgeDeleted` wipes the name, email, sign-in ways and the names and phones on bookings.
  Bookings, payments and their append-only history stay, as accounting needs them. `/api/cron/purge` runs it when a
  scheduler calls it with `CRON_SECRET`; until that is set up nothing is wiped automatically.
- Not on the server yet (still the design's sample, kept on the device only): travellers, notification choices,
  Chista's memory, reporting a problem, reviews, partner applications.

## Consequences

- Before launch: set `CRON_SECRET` and a daily call to `/api/cron/purge` (Vercel Cron now, cron on our own server later).
- The copy downloads at once instead of arriving by email, as there is no email service yet.
