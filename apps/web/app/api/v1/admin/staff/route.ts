import { adminApi } from '@/server/admin/http';
import { invite, InviteInput, listStaff } from '@/server/admin/staff';
import { body, json } from '@/server/http';

export const dynamic = 'force-dynamic';

// The team. Owners only; inviting someone needs a fresh device check.
export function GET(request: Request) {
  return adminApi(request, { roles: ['owner'] }, async ({ db, staff }) => json({ staff: await listStaff(db, staff) }));
}

export function POST(request: Request) {
  return adminApi(request, { roles: ['owner'], fresh: 'sensitive' }, async ({ db, staff }) =>
    json({ member: await invite(db, staff, await body(request, InviteInput)) }, 201),
  );
}
