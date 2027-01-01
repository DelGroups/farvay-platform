import { adminApi } from '@/server/admin/http';
import type { Role } from '@/server/admin/access';
import { today } from '@/server/admin/today';
import { json } from '@/server/http';

// The team's "Today" page (ADR 0051): bookings, rides under way, what needs a person. Every team role; money only for
// owners and the money team.
export function GET(request: Request) {
  return adminApi(request, {}, async ({ db, staff }) => json(await today(db, staff.member.role as Role)));
}
