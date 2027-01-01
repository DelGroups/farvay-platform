# ADR 0034: Tickets come from a seller, behind one replaceable connection

Status: proposed, 2027-01-01

## Context

Del (2027-01-01): tickets follow the model of the city's main ticket seller: fixed prices set by the seller, no offers.
A partnership with that seller is likely but not signed, so nothing may name it, copy its texts or depend on its system yet.
In that model the seller, not each venue, holds the stock, keeps tickets for a short time while the buyer pays,
issues the entry code once paid, checks it at the entrance, and decides refunds by each event's own rule
(many sights cannot be refunded; events often allow it until shortly before the start, less a fee).

## Decision

- Every place names its seller (`Place.seller` in `lib/ticket-data.ts`): `own` (a company in our partner panel, today the sample boat)
  or `city-seller` (the stand-in for the city's seller, today every other place).
- `server/tickets/sellers.ts` is the only code that talks to a seller. A seller has four steps:
  `hold` when the order is made (kept until the order's time to pay runs out), `issue` once paid (one entry code per ticket),
  `cancel` when the traveller cancels within the ticket's own rule (the seller must agree, else 409 `seller_refused_cancel`, no money moves),
  and `release` when an unpaid order ends.
- `own` keeps today's behaviour: the boat's seats counted under a lock, our short door code, checked in the partner panel.
- `city-seller` is a stand-in: no stock limit, its own code form, never refuses a cancel within the rule, no calls outside Ride2Room.
  Its tickets say "not valid at the gate yet".
- `ticket_item` keeps `seller` and `seller_hold` (migration 0033). Each step is an event: `seller.held`, `seller.issued`,
  `seller.cancelled`, `seller.released`.
- The API shows each place's and each ticket's seller (`seller.id`, `seller.name`, `seller.entry`: how the ticket is shown at the entrance).
- A combo ticket is sold only when all its places have the same seller.

## When a real seller is connected

- Replace only the `city-seller` adapter. These rules must hold before a real seller is switched on (senior review):
  - Today the interface is handed our database transaction. A real seller's calls go over the network and do not roll back with it,
    so calls to a seller happen **outside** the database transaction, after a recorded intent (an outbox row), with an idempotency key sent
    to the seller, and with compensation on failure (release a hold whose order was not written; re-issue or release when our commit fails).
  - Until that exists, an order holds tickets from **one seller only** (today one real seller at most, so two sellers agreeing and refusing
    differently inside one cancel cannot happen).
  - Issuing failing after the payment is captured must not undo the payment: record "paid, codes pending" and retry with a job,
    instead of throwing inside the payment settle (which would drop and retry the payment notice).
  - What a seller returns is data, never instructions: exactly one code per ticket in a strict form (`issueCodes`), else nothing is stored.
    An unknown seller id is an error, never a fallback to another seller.
  - Entry codes get a partial unique index on `ticket_item (place_id, code) where code is not null`, with a retry on a clash,
    once the live data is checked for old repeats (security review); until then uniqueness is a lookup in the `own` seller.
- Take prices, sessions, price categories (for example visitors from abroad), seats and each event's cancel rule from the seller's catalogue
  instead of the sample catalogue, and keep the price the traveller saw (`expectedTotal`).
- The seller's entry check replaces our door check for its tickets; the partner panel's door check stays for `own` sellers only.
- How the entry code reaches the traveller (a code, a wallet pass, or the seller's app) is agreed in the contract; the page promises nothing until then.

## Not yet

Concerts, theatre and children's events with sessions and seat maps (need an approved design), price categories by visitor type,
a fee on refunds, partial cancel.
