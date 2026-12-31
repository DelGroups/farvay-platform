import { adminApi } from '@/server/admin/http';
import { reported } from '@/server/admin/content';
import { json } from '@/server/http';

// Reviews to look at before they stay up (owners and support). The writer's name is not shown.
export function GET(request: Request) {
  return adminApi(request, { roles: ['owner', 'support'] }, async ({ db }) => json({ reported: await reported(db) }));
}
