import { moreTime } from '@/server/admin/actions';
import { adminApi } from '@/server/admin/http';
import { json } from '@/server/http';

// Give an open request more time for offers, once (owners and support). The minutes come from the rules.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return adminApi(request, { roles: ['owner', 'support'] }, async ({ db, staff }) => json(await moreTime(db, staff, id)));
}
