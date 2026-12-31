import { adminApi } from '@/server/admin/http';
import { adminMe } from '@/server/admin/staff';
import { json } from '@/server/http';

export const dynamic = 'force-dynamic';

// The signed-in team member: role, session limits, Ride2Room's rules for the panel (only after sign-in and device check).
export function GET(request: Request) {
  return adminApi(request, {}, async ({ db, staff }) => json({ me: await adminMe(db, staff) }));
}
