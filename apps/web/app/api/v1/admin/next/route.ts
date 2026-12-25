import { signedInApi } from '@/server/admin/http';
import { nextStep } from '@/server/admin/staff';
import { json } from '@/server/http';

export const dynamic = 'force-dynamic';

// After the email code: what to do before the admin panel opens (add a device, confirm on it, or nothing).
export function GET(request: Request) {
  return signedInApi(request, async ({ db, s }) => json(await nextStep(db, s)));
}
