# ADR 0002: Payments behind one interface

- Status: accepted (2026-12-02)

## Context

Del handles the company, payment provider and contracts. The provider is not chosen yet, and payments must not block the build.

## Decision

- A `payments` module exposes one interface: `createCheckout`, `getStatus`, `refund`, `handleWebhook`, `payoutToProvider`.
- Each provider is an adapter behind it. A **sandbox adapter** is used until Del names the provider; switching provider touches only the adapter.
- Customers pay on the provider's hosted page; Farvay never receives card data (PCI-DSS SAQ A).
- Default money flow (to confirm with Del): Farvay collects the full amount and pays the provider after the service. The data model also supports commission-only, so the flow can change without a migration of history.
- Amounts in integer minor units plus currency code; idempotency key on every call; webhook signatures verified; every state change written to the booking event log.

## Consequences

The real provider integration is a bounded task (one adapter plus its tests) whenever Del is ready.
