# ADR 0013: The brand is Ride2Room, set in one place

Status: accepted, 2026-12-31. Del chose Ride2Room as the final name in place of Farvay and bought ride2room.com, .org and .online. The trademark check (WIPO, USPTO, TMview, the Azerbaijani register) found no conflict.

## Decision

- The name lives in `apps/web/lib/brand.ts` (`BRAND`) and the logo in `apps/web/brand/logo.svg`. Code, emails, metadata, JSON-LD, `llms.txt` and the OpenAPI file say Ride2Room.
- The approved designs were drawn as "Farvay". They are still imported and stored as they are (ADR 0004), and served under the brand: `withBrand()` swaps every drawn logo (`<svg class="logo">`) for `brand/logo.svg`, keeping the design's class so the size stays, and changes the name in words. Lower-case `farvay` is left alone: it is in storage keys, ids and file names that must not change for people already using the site. A new name or logo is one file, not eight design rebuilds. When a design thread rebuilds a page with the new name, the layer simply finds nothing to change.
- Internal names stay: the repository, the npm workspace `@farvay/web`, database ids such as `demo-partner`, and browser storage keys.
- The logo file rules: one `<svg>` with a viewBox, ink in `fill="currentColor"`, the gold accent in `fill="var(--lg,#D9B25A)"`, no width or height, no scripts (checked when served). Until the final lettering is chosen the file is a placeholder, and the rename goes live together with the final logo.

## The domain

The site moves to `https://ride2room.com`. The public address is baked in at build time, so the switch is one deploy. Do not add the domain to Vercel earlier: Vercel's production address (used when `SITE_URL` is unset) would change at the next build, before Google sign-in knows the new address.

Checklist:
1. Del: DNS for ride2room.com points at Vercel (the A and CNAME records Vercel recommends for the project).
2. Del: ride2room.com verified with the email service, or no sign-in codes are delivered.
3. Del: Google sign-in lists `https://ride2room.com` as an origin and `https://ride2room.com/api/auth/callback/google` as a redirect.
4. Del: admin team members have backup codes. Passkeys belong to the address they were made on, so each member adds their device again on the new address.
5. Add ride2room.com and www.ride2room.com to the Vercel project (www redirects to the bare domain), and set farvay.vercel.app to redirect to https://ride2room.com: after the switch sign-in only works on the new address.
6. Set `SITE_URL=https://ride2room.com` and `MAIL_DOMAIN=ride2room.com`, then redeploy. Better Auth's base address, trusted origin and the passkey rpID all follow `SITE_URL`; check sign-in with a code, Google sign-in and the admin device check on the new address.
