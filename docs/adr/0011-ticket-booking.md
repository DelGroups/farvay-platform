# ADR 0011: Fixed-price tickets, first version

Status: accepted, 2026-12-28

## Context

The ticket pages are approved (Del, 2026-12-25). Tickets are fixed price: they are booked at once at the published price,
with no bidding. The places, hours, prices and the evening boat on the page are samples until a ticket seller or supplier joins.
The page says: free cancellation until the end of the day before the visit, the money back to the same card; a ticket for
today cannot be cancelled. Del has not confirmed this cancel rule as final; it is the page's rule and is kept in one function.

## Decision

- Catalogue: `lib/ticket-data.ts`, generated from the approved page's data, read through `lib/tickets.ts`
  (`placeById`, `hoursOn`, `closedReason`, `itemPrice`, `freeCancelUntil`, `sampleSeats`). The page, the markdown twin and the API show the same numbers.
  When a supplier joins, the catalogue, seats and door codes move behind these functions.
- Tables: `ticket_order` (one order, one payment, one total), `ticket_item` (one place or combo, day, time, quantities, price, code),
  `ticket_payment`. Every change is written to the append-only `event` table.
- The order is checked on the server: the day is open and within a year, the boat needs a time and a phone,
  ticket types exist, a small child comes with a paying ticket, and the price is the one the person saw (`expectedTotal`, else 409 `price_changed`).
- The boat's seats: the page's sample numbers minus Farvay's own paid and still-payable orders, checked under a transaction lock per departure,
  so two people cannot take the last seat.
- Payment: one sandbox payment per order, the same hosted-page flow as transfers and hotels (ADR 0002). Unpaid orders end after
  `ticket.pay_minutes` (a database setting) and their seats go back; a payment that arrives too late, or after the order was
  cancelled or expired (its payment voided), is refunded at once. Payment and cancel decide under the order's row lock.
- Paid tickets get a short code each. Until a supplier exists the page marks them as a test booking, not valid at the gate.
- Cancel: the whole order, free while every ticket in it is within its own rule; an unpaid order can always be cancelled.

## Each ticket has its own cancellation rule (Del, 2026-12-29)
There is no single rule for all tickets: each follows its seller's or venue's rule, and they can differ. A place carries
`cancel: { freeDaysBefore } | null` (null = no free cancellation). The last free day is worked out when the ticket is bought
and kept on the ticket, so a later change to a place's rule never changes tickets already sold. The API shows each place's
`cancelRule` in words and each ticket's `freeCancelUntil`. The sample places keep the approved page's rule (the day before).
A real ticket supplier's rule replaces these when one is connected.
- Guests book without an email code (anonymous session); their orders join the account when they sign in. Orders show in My trips,
  in the data export, and the name, email and phone are wiped 30 days after the account is deleted.

## Not yet

A real supplier (live seats, real gate codes, its own cancel rules), email with the tickets, calendar and share files, partial cancel,
and the ticket seller's panel.
