# ADR 0013: The brand is Ride2Room, set in one place

Status: accepted, 2026-12-31. Del chose Ride2Room as the final name in place of Farvay and bought ride2room.com, .org and .online. The trademark check (WIPO, USPTO, TMview, the Azerbaijani register) found no conflict.

## Decision

- The name lives in `apps/web/lib/brand.ts` (`BRAND`) and the logo in `apps/web/brand/logo.svg`. Code, emails, metadata, JSON-LD, `llms.txt` and the OpenAPI file say Ride2Room.
- The approved designs were drawn as "Farvay". They are still imported and stored as they are (ADR 0004), and served under the brand: `withBrand()` swaps every drawn logo (`<svg class="logo">`) for `brand/logo.svg`, keeping the design's class so the size stays, and changes the name in words. Lower-case `farvay` is left alone: it is in storage keys, ids and file names that must not change for people already using the site. A new name or logo is one file, not eight design rebuilds. When a design thread rebuilds a page with the new name, the layer simply finds nothing to change.
- Internal names stay: the repository, the npm workspace `@farvay/web`, database ids such as `demo-partner`, and browser storage keys.
- The logo file rules: one `<svg>` with a viewBox, ink in `fill="currentColor"`, the gold accent in `fill="var(--lg,#D9B25A)"`, no width or height, no scripts (checked when served). Until the final lettering is chosen the file is a placeholder, and the rename goes live together with the final logo.

## The domain

The site moves to `https://ride2room.com`. Because the public address is baked in at build time (ADR 0003 follow-up), the switch is one deploy: add ride2room.com (and www) to the Vercel project, set `SITE_URL=https://ride2room.com` and `MAIL_DOMAIN=ride2room.com`, then redeploy. Before that: the domain's DNS points at Vercel, the domain is verified with the email service (otherwise no sign-in codes are delivered), and Google sign-in lists the new address. Admin passkeys are tied to the address they were made on, so team members add their device again on the new address (with a backup code or another owner).
