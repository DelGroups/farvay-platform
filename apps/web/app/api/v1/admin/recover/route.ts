import { signedInApi } from '@/server/admin/http';
import { recover, RecoverInput } from '@/server/admin/staff';
import { body, json } from '@/server/http';

// Lost device: right after the email code, one backup code lets the person add a new device.
export function POST(request: Request) {
  return signedInApi(request, async ({ db, s }) => json(await recover(db, s, (await body(request, RecoverInput)).code)));
}
