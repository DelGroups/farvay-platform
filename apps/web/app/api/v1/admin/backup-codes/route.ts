import { adminApi } from '@/server/admin/http';
import { newBackupCodes } from '@/server/admin/staff';
import { json } from '@/server/http';

// Ten new backup codes, shown once. Needs a fresh device check.
export function POST(request: Request) {
  return adminApi(request, { fresh: 'sensitive' }, async ({ db, staff }) => json(await newBackupCodes(db, staff), 201));
}
