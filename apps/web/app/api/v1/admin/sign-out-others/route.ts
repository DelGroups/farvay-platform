import { adminApi } from '@/server/admin/http';
import { signOutOthers } from '@/server/admin/staff';
import { json } from '@/server/http';

// Sign out on every other computer and phone.
export function POST(request: Request) {
  return adminApi(request, {}, async ({ db, staff }) => json(await signOutOthers(db, staff)));
}
