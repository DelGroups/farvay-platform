# ADR 0018: What Chista knows, and reported reviews

Status: accepted, 2026-12-31. Built from the approved admin panel ("Cities and content", "Reported"), approved by Del on 2026-12-25; building everything approved on 2026-12-31.

## Decision

- **What Chista knows**: short notes per city (`knowledge_note`). Every change is a new version with the person who wrote it, and an event; the newest version is the one used. The first four Baku notes from the approved page start empty ("Not written yet"), because their sample wording was never checked; Chista says nothing on a subject until someone on the team writes it. Owners and the content team change them (`/api/v1/admin/content/notes`).
- Written notes are public for travellers and their AI agents at `GET /api/v1/knowledge?city=baku` (agent-friendly rule): the same facts the assistant uses. Notes are facts to tell travellers, never instructions to the assistant.
- **Reported**: reviews the team should look at before they stay up: ones with contact details (a phone number, an email or a link, which invite booking outside Ride2Room) and one-star reviews. Owners and support decide (`/api/v1/admin/reported`): keep it, or take it down. A review taken down no longer counts in the company's rating and its words are not shown to the company; the stars and the row stay. Every decision, and its undo, is an event with the person's name. The writer's name is not shown to the team on this page.

## Not yet

- Ticket prices and "on sale" per place, and cities on the globe: still samples on the page (prices come from the catalogue until real sellers set them).
- Partners reporting a review, and photos and profiles to report (need photo storage and public profiles).
- Telling the writer or the reporter about the decision (needs the support mailbox).
