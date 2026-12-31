import { adminApi } from '@/server/admin/http';
import { json } from '@/server/http';
import { teamReopen } from '@/server/support/service';

// Reopen a support case (owners and support). Recorded as an event.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return adminApi(request, { roles: ['owner', 'support'] }, async ({ db, staff }) => json(await teamReopen(db, staff.member.id, id)));
}
