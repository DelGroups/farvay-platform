# ADR 0054: The admin "AI agents" page from what really runs

Status: accepted, 2027-01-01. Investor walk-through: the agents page showed the design's samples (38 chats, costs in dollars).

## Decision

- **`GET /api/v1/admin/agents`** (owners only) says which reader Chista uses (written rules, or Claude once its key is set), how many requests she read today and yesterday and for how many people, how many of those went to Claude, the daily limits from the settings (`assistant.*`), and how many notes she may use.
- The support agent and the ride watcher are not built yet. The page says so, and that their work comes to a person (with the number of open cases).
- No switches and no cost in dollars yet: there is no on/off setting for the agents, and `assistant_use` keeps only two days (ADR 0022). Both come with the real agents.
