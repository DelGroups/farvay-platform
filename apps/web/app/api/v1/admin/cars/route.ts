import { adminApi } from '@/server/admin/http';
import { json } from '@/server/http';
import { carsToCheck } from '@/server/partner/photos';

// Cars waiting for their photo check (owners and support).
export function GET(request: Request) {
  return adminApi(request, { roles: ['owner', 'support'] }, async ({ db }) => json({ cars: await carsToCheck(db) }));
}
