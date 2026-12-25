# ADR 0004: Approved page designs are served as they are

- Status: accepted (2026-12-25)

## Context

Del approves every page design as a working page (Home W02, the transfer path W09 to W26, the hotel pages). The rule is that an approved design is reused exactly, never replaced by a simpler version. The designs are finished HTML, CSS and JavaScript with their own small WebGL globe, and fit the speed budget (about 250 KB on a phone).

Rewriting them as React components now would risk changing the approved look and would add the React runtime (about 100 KB) to pages that do not need it yet.

## Decision

- `apps/web/scripts/import-design.mjs` copies an approved design into `apps/web/designs/<name>.html` and its pictures into `apps/web/public/assets/<name>/`. It changes only what a real site needs: preview links become site addresses, relative file paths become absolute, preview-only tags go.
- Next.js route handlers serve them as static pages at `/`, `/baku`, `/baku/transfers`, `/baku/hotels`, each with its markdown twin (`.md`, or `Accept: text/markdown`), canonical link and structured data.
- When the backend connects (sign-in, requests, offers, payment), each screen moves into React components one at a time. The Playwright agent tests in `apps/web/tests` are the safety net: the flow and the names must stay the same.
- When Del approves a design change, re-run the import script with the new design build; never hand-edit `designs/*.html`.

## Consequences

The site matches the approved designs exactly and stays fast. Until a screen moves to React, its sample data lives inside the design file; the public API (`/api/v1/...`) must show the same numbers, and a test checks this for transfer prices.
