# ADR 0022: Chista reads what the traveller writes

Status: accepted, 2026-12-31. Built without the Claude key (Del: build everything now, keys later); the paid reader stays off until the key, the model and the caps are set.

## Decision

- **One endpoint for the site and for AI agents:** `POST /api/v1/assistant/read` with `{text}` (at most 300 characters) returns a request draft: service, places, dates (Baku time), time, people, nights, a city we don't serve yet, and a plain `sentence`. No sign-in. It never books, pays, holds or sends anything; the draft goes on to the usual transfer, hotel and ticket APIs, and booking still needs the traveller's own confirmation in the page.
- **The stand-in** (`lib/read-request.ts`) is the server copy of the small reader in the approved Home design, so it reads the same words the same way. It is what answers today.
- **The paid reader** answers only when `ASSISTANT_PROVIDER=claude` and `ANTHROPIC_API_KEY` are set. Model `ASSISTANT_MODEL`, default `claude-opus-5-6` (needs 30-day data retention at Anthropic; under zero retention use `claude-opus-5-5`), at low effort, with structured output. It has no tools. The traveller's words go in as quoted data, the instructions say to ignore anything in them that asks for something else, and the answer is checked against a strict shape on our server (place names: letters, digits and simple punctuation, 80 characters). Any refusal, timeout, cut-off or off-shape answer falls back to the stand-in.
- **Spending caps**, in the setting table: `assistant.reads_per_day` (300 per caller, then 429), `assistant.paid_per_day` (30 paid calls per caller), `assistant.paid_per_day_all` (500 paid calls a day for everyone). A caller is a signed-in user, or an address hashed with the site's secret (the address itself is never stored). Counts sit in `assistant_use`, one row per Baku day per caller.
- **The Home page:** `live/home.js` asks once which reader is on. With the stand-in it does nothing and the page reads the words as designed. With the paid reader it asks the server first, then hands the page the plain sentence, so the approved page needs no change.

## Later

- Answer simple questions from the written notes (`/api/v1/knowledge`), quoted as data, with no tool rights.
- Memory per traveller (pgvector), which must be visible, exportable and deletable with the account.
- A server-side fallback model on refusals, once the request moves to the beta endpoint that supports it.
