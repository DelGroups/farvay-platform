import { agentsNow } from '@/server/admin/agents';
import { adminApi } from '@/server/admin/http';
import { json } from '@/server/http';

// What the AI agents really do today (ADR 0054). Owners only, as on the approved page; read only.
export function GET(request: Request) {
  return adminApi(request, { roles: ['owner'] }, async ({ db }) => json(await agentsNow(db)));
}
