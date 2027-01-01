# ADR 0031: A sent request opens on the transfer page; offer emails

Status: accepted (2027-01-01)

## Context

The trip planner sends one transfer request per ride (ADR 0026), and its approved design has no screen to compare and
choose offers. The transfer page already compares, chooses and pays real offers (ADR 0028), but only for the request
sent from that page in the same tab. My trips listed open requests with a link to the empty transfer page, and no
email told a traveller that a company had answered.

## Decision

- `/baku/transfers?request=<id>` opens that request's offers on the transfer page: the page asks the server for the
  request (only its own traveller gets it; anyone else is told to sign in with the email they used), fills the
  page's trip from it and shows `#offers`, where choosing and paying work as for a request sent from the page.
- The planner's sent page lists each ride with offers as a link there ("See 2 offers and choose"). My trips links
  each open request there.
- When a company sends its own price on a transfer request through the partner panel or API, the traveller gets an
  email at the address they signed in with (checked by a code) with that link. A failed email is logged and never
  undoes the offer. Sample companies' instant prices and automatic prices send no email.

## Not yet

- One offer for the whole planned way (ADR 0026).
- A digest instead of one email per offer if travellers get many.
