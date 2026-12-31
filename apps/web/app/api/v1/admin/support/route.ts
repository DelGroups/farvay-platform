import { adminApi } from '@/server/admin/http';
import { json } from '@/server/http';
import { teamCases } from '@/server/support/service';

// Open support cases (owners and support): the traveller's name and words, never their email or phone.
export function GET(request: Request) {
  return adminApi(request, { roles: ['owner', 'support'] }, async ({ db }) => json({ cases: await teamCases(db) }));
}
