# 0010. Admin panel: sign-in with a device check, roles, backup codes and session limits

Date: 2026-12-25 · Status: proposed (needs the senior and the security review)

## Context

The admin panel can change Farvay's rules, the team and, later, money. Del asked to do it "the way successful global
products do": invite only, an email code plus a device check, safe recovery for a lost device, a new check before
sensitive steps, roles. The sample code 123456 accepted on test deployments must never open it (ADR 0009).

## Decision

- **Team**: `staff_member` (email, role, sample flag). Roles `owner`, `support`, `money`, `content`, checked on the server
  on every `/api/v1/admin/*` call (`server/admin/access.ts`, `requireStaff`). The last owner can never be lowered or
  removed (checked in one transaction). Replaces the unused `staff_role` table of ADR 0009.
- **First owner**: set `FIRST_OWNER_EMAIL` in the server settings once. It is read only while the team has no real owner,
  so it can never add a second owner later. Everyone else is invited by an owner.
- **Sign-in**: email code (Better Auth), then a **device check** (passkey via `@better-auth/passkey`, user verification
  required: face, fingerprint or screen lock). Only the device check makes a session an admin session (`admin_session`).
  A passkey never signs anyone in alone: it must follow an email code from the last 10 minutes on the same browser, or
  renew an admin session that is still open. Passkeys are only for the team for now; travellers do not see them.
- **Adding a device** is allowed: right after the email code for a member who was invited or whose devices an owner
  reset (an explicit `staff_member.may_enrol` flag, cleared when the device is added, never inferred from "has no
  device"); right after a backup code; or, for one more device, within a fresh device check. Listing, renaming or
  deleting devices needs a fresh device check too.
- **Test teams** (sample owners, open only with sample codes) see and change only test members, never write rules, and
  are never created on Vercel (live site or previews).
- **Backup codes**: ten one-time codes (8 letters and numbers), shown once, stored only as scrypt hashes (Better Auth's
  password hasher). A used code removes all old devices and other sessions, lets the person add one new device, and
  tells the other owners by email. Five wrong codes in 15 minutes lock recovery for 15 minutes.
- **Owner reset**: an owner can reset another member's device (sessions, devices and codes removed).
- **Session limits** from the settings (`rules.session.idleMinutes`, `maxHours`, `freshMinutes`; safe defaults 30 min,
  12 h, 5 min in code). The server ends the session itself when unused or too long. A device check renews the check
  time, never the start time. Only real use counts: the page's background check (`GET /api/v1/admin/session`) asks
  whether the session is open without renewing it; the page renews through `/me` only after a click, key or touch.
- **Fresh check**: invites, roles, removals, device resets, backup codes and rule changes need a device check from the
  last `freshMinutes`. A payout (when payouts exist) needs a device check of its own from the last 2 minutes, usable once.
- **Test sites**: with sample codes on, only `sample` members (made from `ADMIN_DEMO_EMAIL`, tests only) open; on a real
  site sample members never open. A sample owner can only invite sample members.
- **Rules**: owners save Farvay's rules (`PUT /api/v1/admin/rules`) into the setting table; each change is written to the
  append-only history with the old values. Values stay out of this repository.

## Consequences

- The admin panel needs a real email service (`EMAIL_API_KEY`) and `SANDBOX_CODES` off before anyone can use it on the
  live site; until then it stays closed there.
- Device checks need a named host (WebAuthn): tests run on `localhost`.

## Work pages (2026-12-28)
`GET /api/v1/admin/work` is for owners and support only, and read only. It returns open transfer requests with their visible offers, bookings from the last 30 days, the companies and new partner applications. A traveller appears by the name on their account (or "Guest"); no email or phone number is sent. The page escapes every one of these texts before the design shows them. Money, payouts, shares and partner papers stay samples, and the pages say so, until they are built.
Work actions (2026-12-28): remind a company about a request (once per company) and give a request more time (once, by `rules.limits.extraMinutes`) are open to owners and support. Approving or declining a partner application is owners only. Each action is an event with `staff:<member id>` as actor. Adding an offer on a company's behalf is not connected yet. Every list is capped at 200 rows.

## Payments page (2026-12-28)
`GET /api/v1/admin/money` (owners and the money team, read only) lists the card payments of the last 30 days for rides,
hotels and tickets, and the refunds with their reason from the refund's own event. It shows the traveller's name and the
booking reference, never an email, phone or card detail. Payouts to partners and Farvay's share stay samples until the
payment provider and the business rules exist.
