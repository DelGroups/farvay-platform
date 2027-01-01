import { changeLog } from '@/server/admin/changes';
import { adminApi } from '@/server/admin/http';
import { json } from '@/server/http';

// The team's change log (ADR 0052): who did what and when, newest first. Owners only; read only, as the events are.
export function GET(request: Request) {
  return adminApi(request, { roles: ['owner'] }, async ({ db, staff }) => json(await changeLog(db, staff.member.sample)));
}
