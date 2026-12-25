# ADR 0003: Vercel first, own server before launch

- Status: accepted (Del, 2026-12-25)

## Context

Del wants the site live on a real link early, on Vercel's free plan, and moved to a host or own server later. ADR 0001 planned Hetzner from the start.

## Decision

- Build and preview on Vercel now. Every pull request gets a preview link for Del.
- Keep the code portable: no Vercel-only features (no Edge Config, Vercel KV/Blob, Vercel-specific image optimisation or cron). Next.js runs with `output: 'standalone'`, and `apps/web/Dockerfile` builds the same site for any server.
- Settings come from environment variables only (`SITE_URL`, later database and payment keys), set in Vercel or on the server, never in the repo.
- Move to our own server (Hetzner, Docker) before the real launch: live driver location, chat and the agent that watches every trip need always-on processes, which are simpler and cheaper to predict on our own server.

## Consequences

Moving host is a deploy change, not a code change. Vercel's free plan is for non-commercial use; switch to Pro or move before taking real bookings.
