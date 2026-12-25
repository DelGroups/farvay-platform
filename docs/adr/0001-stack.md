# ADR 0001: Technology stack

- Status: accepted (Del approved the plan on 2026-12-02)

## Context

Farvay is built by AI agents with one human product owner. The stack must be mainstream (agents are strongest there), use one language end to end, and be cheap to run on a single Hetzner server at launch.

## Decision

- **Language:** TypeScript (strict) for web, API and workers.
- **Web:** Next.js (App Router) + React + Tailwind. Server rendering for SEO and speed.
- **3D:** three.js through React Three Fiber; GLB assets compressed with Draco/Meshopt, textures as KTX2; loaded after first paint; lighter mobile scenes.
- **API:** NestJS modular monolith. Modules: identity, customers, requests, bidding, bookings, payments, providers, notifications, assistant, admin. Modules talk through interfaces, so a module can be split out later.
- **Data:** PostgreSQL 16+ with pgvector (assistant memory). Prisma or Drizzle for schema and migrations (chosen in the first backend PR).
- **Jobs and realtime:** Redis + BullMQ (bid deadlines, reminders, email); WebSockets for live bids.
- **Auth:** Better Auth (passkeys, magic link, Google, Apple).
- **Assistant:** Claude API with tool use; a cheaper model for routine turns, a stronger one for building requests and comparing bids; per-user cost caps.
- **Hosting:** Vercel first, then Hetzner (EU) with Docker before the real launch (see ADR 0003); deployed by Coolify or Kamal there; Cloudflare for CDN, WAF and DDoS; Cloudflare R2 for 3D assets.
- **Messaging:** transactional email (Resend or Postmark) and Web Push. No WhatsApp.
- **Monitoring:** Sentry; uptime monitoring with alerts.
- **Mobile:** PWA first; native apps (Expo) after the market is proven.
- **Testing:** Vitest, Playwright, axe, Lighthouse CI, Semgrep.

## Consequences

One codebase and one deploy path keep the error surface small. A single server is a single point of failure at launch; mitigated by off-server backups and a tested restore, and revisited before the second country.
