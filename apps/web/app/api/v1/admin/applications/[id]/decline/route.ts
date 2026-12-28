import { declineApplication, DeclineInput } from '@/server/admin/actions';
import { adminApi } from '@/server/admin/http';
import { body, json } from '@/server/http';

// Say no to an application, with a reason (owners only).
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return adminApi(request, { roles: ['owner'] }, async ({ db, staff }) => json(await declineApplication(db, staff, id, await body(request, DeclineInput))));
}
