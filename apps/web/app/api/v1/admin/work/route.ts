import { adminApi } from '@/server/admin/http';
import { teamWork } from '@/server/admin/work';
import { json } from '@/server/http';

export const dynamic = 'force-dynamic';

// Open requests, recent bookings and the companies, for the team's work pages. Owners and support only; read only.
export function GET(request: Request) {
  return adminApi(request, { roles: ['owner', 'support'] }, async ({ db }) => json(await teamWork(db)));
}
